//! What is really behind the window, seen through glass.
//!
//! Windows only offers apps a blurred view of what is behind them. To bend it, a thread
//! asks for the picture of the screen without Sorty in it, and draws that through a
//! shader beneath the interface. The picture stays in graphics memory: it is never
//! stored or passed on, and nothing is asked for while the window can't be seen.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{E_FAIL, HMODULE, HWND, POINT, RECT};
use windows::Win32::Graphics::Direct3D::Fxc::{D3DCOMPILE_OPTIMIZATION_LEVEL3, D3DCompile};
use windows::Win32::Graphics::Direct3D::{
    D3D_DRIVER_TYPE_UNKNOWN, D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST, ID3DBlob, ID3DInclude,
};
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::DirectComposition::{
    DCompositionCreateDevice, IDCompositionDevice, IDCompositionTarget, IDCompositionVisual,
};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::Graphics::Dxgi::Common::{
    DXGI_ALPHA_MODE_IGNORE, DXGI_FORMAT, DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_FORMAT_UNKNOWN,
    DXGI_MODE_ROTATION_IDENTITY, DXGI_MODE_ROTATION_UNSPECIFIED, DXGI_SAMPLE_DESC,
};
use windows::Win32::Graphics::Dxgi::*;
use windows::Win32::Graphics::Gdi::{
    ClientToScreen, HMONITOR, MONITOR_DEFAULTTONEAREST, MonitorFromWindow,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClientRect, IsIconic, IsWindow, IsWindowVisible, SetWindowDisplayAffinity,
    WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
};
use windows::core::{Error, Interface, PCSTR, Result, s};

const SHADER: &str = include_str!("live_glass.hlsl");
/// The most that the shader's edge bends light before it is scaled to 1.
const STRONGEST: &str = "0.44298";
const FORMAT: DXGI_FORMAT = DXGI_FORMAT_B8G8R8A8_UNORM;
/// Time between pictures. Glass softens motion, so more would only cost power.
const FRAME: Duration = Duration::from_millis(15);
const WAIT_HIDDEN: Duration = Duration::from_millis(250);
const WAIT_FAILED: Duration = Duration::from_millis(400);
const WAIT_START: Duration = Duration::from_secs(4);
/// Changes are looked for in a copy this many halvings smaller.
const SMALL: u32 = 3;

/// Most smaller sheets of glass on top of the window's own.
pub const PANES: usize = 6;

/// A smaller sheet, such as a sidebar. Lengths are in screen pixels.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct LivePane {
    /// Left, top, right and bottom within the window.
    pub area: [f32; 4],
    pub radius: f32,
    pub frost: f32,
    pub edge: f32,
    pub reach: f32,
}

/// Lengths are in screen pixels; `split` and `splay` are shares from 0 to 1.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct LiveLook {
    pub frost: f32,
    pub reach: f32,
    pub edge: f32,
    pub split: f32,
    pub splay: f32,
    /// Those without an area are left out.
    pub panes: [LivePane; PANES],
}

struct Shared {
    look: Mutex<LiveLook>,
    stop: AtomicBool,
}

/// Glass over the live picture behind a window. Goes away when dropped.
pub struct LiveGlass {
    shared: Arc<Shared>,
    worker: Option<thread::JoinHandle<()>>,
}

impl LiveGlass {
    /// While it exists, screenshots and screen sharing leave the window out: otherwise
    /// it would see itself. Fails where the screen can't be read, such as over a
    /// remote connection.
    pub fn start(window: isize, look: LiveLook) -> Result<Self> {
        let shared = Arc::new(Shared {
            look: Mutex::new(look),
            stop: AtomicBool::new(false),
        });
        let (started, result) = mpsc::channel();
        let theirs = Arc::clone(&shared);
        let worker = thread::Builder::new()
            .name("live glass".into())
            .spawn(move || run(HWND(window as *mut _), &theirs, &started))
            .map_err(|_| Error::from(E_FAIL))?;
        let glass = Self {
            shared,
            worker: Some(worker),
        };
        result
            .recv_timeout(WAIT_START)
            .unwrap_or_else(|_| Err(E_FAIL.into()))?;
        Ok(glass)
    }

    pub fn set_look(&self, look: LiveLook) {
        *self
            .shared
            .look
            .lock()
            .unwrap_or_else(PoisonError::into_inner) = look;
    }
}

impl Drop for LiveGlass {
    fn drop(&mut self) {
        self.shared.stop.store(true, Ordering::Relaxed);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

fn run(window: HWND, shared: &Shared, started: &mpsc::Sender<Result<()>>) {
    // SAFETY: Accepts any handle. The same is true of the reset below.
    if let Err(error) = unsafe { SetWindowDisplayAffinity(window, WDA_EXCLUDEFROMCAPTURE) } {
        let _ = started.send(Err(error));
        return;
    }
    let mut announced = false;
    // SAFETY: As above.
    while !shared.stop.load(Ordering::Relaxed) && unsafe { IsWindow(Some(window)) }.as_bool() {
        // The screen may be locked, asleep or changing its size, so failures are retried.
        let result = Stage::new(window).and_then(|mut stage| {
            stage.draw(shared)?;
            if !announced {
                announced = true;
                let _ = started.send(Ok(()));
            }
            stage.keep_drawing(shared)
        });
        if let Err(error) = result {
            if !announced {
                let _ = started.send(Err(error));
                break;
            }
            thread::sleep(WAIT_FAILED);
        }
    }
    // SAFETY: As above.
    let _ = unsafe { SetWindowDisplayAffinity(window, WDA_NONE) };
}

/// Matches `Look` in the shader.
#[repr(C)]
#[derive(Clone, Copy, Default, PartialEq)]
struct Constants {
    size: [f32; 2],
    room: [f32; 2],
    known: [f32; 4],
    look: [f32; 5],
    unused: [f32; 3],
    panes: [[f32; 4]; PANES],
    kinds: [[f32; 4]; PANES],
}

/// Where the window is on its screen, in pixels.
#[derive(Clone, Copy, Default, PartialEq)]
struct Place {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

/// Pictures that depend on the size of the window.
struct Sheet {
    width: u32,
    height: u32,
    picture: ID3D11Texture2D,
    picture_view: ID3D11ShaderResourceView,
    canvas: ID3D11RenderTargetView,
    small: ID3D11Texture2D,
}

/// Everything needed to draw on one screen.
struct Stage {
    window: HWND,
    monitor: HMONITOR,
    origin: POINT,
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    screen: IDXGIOutputDuplication,
    /// The whole screen as last seen, for when only the window moves.
    seen: Option<ID3D11Texture2D>,
    chain: IDXGISwapChain1,
    constants: ID3D11Buffer,
    sheet: Option<Sheet>,
    drawn: (Place, LiveLook),
    last_small: Vec<u8>,
    // Keep the picture on screen for as long as they exist.
    composition: IDCompositionDevice,
    _target: IDCompositionTarget,
    _visual: IDCompositionVisual,
}

impl Stage {
    fn new(window: HWND) -> Result<Self> {
        // SAFETY: Every pointer passed below is to a local that outlives its call, and
        // structures state their sizes where Windows asks for them.
        unsafe {
            let monitor = MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST);
            let factory: IDXGIFactory2 = CreateDXGIFactory1()?;
            let (adapter, output) = output_of(&factory, monitor)?;
            let area = output.GetDesc()?.DesktopCoordinates;

            let (mut device, mut context) = (None, None);
            D3D11CreateDevice(
                &adapter,
                D3D_DRIVER_TYPE_UNKNOWN,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                None,
                D3D11_SDK_VERSION,
                Some(&mut device),
                None,
                Some(&mut context),
            )?;
            let device: ID3D11Device = device.ok_or(E_FAIL)?;
            let context: ID3D11DeviceContext = context.ok_or(E_FAIL)?;
            let screen = output.cast::<IDXGIOutput1>()?.DuplicateOutput(&device)?;
            // The picture of a turned screen arrives unturned.
            let rotation = screen.GetDesc().Rotation;
            if rotation != DXGI_MODE_ROTATION_IDENTITY && rotation != DXGI_MODE_ROTATION_UNSPECIFIED
            {
                return Err(DXGI_ERROR_UNSUPPORTED.into());
            }

            let place = place_of(window, area)?;
            let chain = factory.CreateSwapChainForComposition(
                &device,
                &DXGI_SWAP_CHAIN_DESC1 {
                    Width: place.width,
                    Height: place.height,
                    Format: FORMAT,
                    SampleDesc: ONE_SAMPLE,
                    BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT,
                    BufferCount: 2,
                    Scaling: DXGI_SCALING_STRETCH,
                    SwapEffect: DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL,
                    AlphaMode: DXGI_ALPHA_MODE_IGNORE,
                    ..Default::default()
                },
                None::<&IDXGIOutput>,
            )?;
            let constants = prepare_pipeline(&device, &context)?;

            let composition: IDCompositionDevice =
                DCompositionCreateDevice(&device.cast::<IDXGIDevice>()?)?;
            // Beneath the interface, which is a window of its own inside this one.
            let target = composition.CreateTargetForHwnd(window, false)?;
            let visual = composition.CreateVisual()?;
            visual.SetContent(&chain)?;
            target.SetRoot(&visual)?;

            Ok(Self {
                window,
                monitor,
                origin: POINT {
                    x: area.left,
                    y: area.top,
                },
                device,
                context,
                screen,
                seen: None,
                chain,
                constants,
                sheet: None,
                drawn: Default::default(),
                last_small: Vec::new(),
                composition,
                _target: target,
                _visual: visual,
            })
        }
    }

    /// Returns when the window should be looked at anew, such as on another screen.
    fn keep_drawing(&mut self, shared: &Shared) -> Result<()> {
        while !shared.stop.load(Ordering::Relaxed) {
            if !self.can_be_seen() {
                thread::sleep(WAIT_HIDDEN);
                // SAFETY: Accepts any handle.
                if !unsafe { IsWindow(Some(self.window)) }.as_bool() {
                    return Ok(());
                }
                continue;
            }
            // SAFETY: Accepts any handle.
            if unsafe { MonitorFromWindow(self.window, MONITOR_DEFAULTTONEAREST) } != self.monitor {
                return Ok(());
            }
            let begun = Instant::now();
            self.draw(shared)?;
            thread::sleep(FRAME.saturating_sub(begun.elapsed()));
        }
        Ok(())
    }

    fn can_be_seen(&self) -> bool {
        let mut cloaked = 0u32;
        // SAFETY: The attribute is a number of the stated size; the rest accept any handle.
        unsafe {
            // Set on another virtual desktop.
            let _ = DwmGetWindowAttribute(
                self.window,
                DWMWA_CLOAKED,
                (&raw mut cloaked).cast(),
                size_of::<u32>() as u32,
            );
            cloaked == 0
                && IsWindowVisible(self.window).as_bool()
                && !IsIconic(self.window).as_bool()
        }
    }

    fn draw(&mut self, shared: &Shared) -> Result<()> {
        let look = *shared.look.lock().unwrap_or_else(PoisonError::into_inner);
        let is_new = self.look_at_screen()?;
        // SAFETY: Accepts any handle, and `place_of` passes it local structures only.
        let mut place = unsafe { place_of(self.window, RECT::default()) }?;
        place.x -= self.origin.x;
        place.y -= self.origin.y;
        let changed = (place, look) != self.drawn;
        if !is_new && !changed {
            return Ok(());
        }
        let Some(seen) = self.seen.clone() else {
            return Ok(());
        };
        self.fit(place)?;
        let Some(sheet) = &self.sheet else {
            return Ok(());
        };

        // SAFETY: The views and textures belong to this device and match in format; the
        // copied box is clipped to both of them; pointers are to locals.
        unsafe {
            let mut whole = D3D11_TEXTURE2D_DESC::default();
            seen.GetDesc(&mut whole);
            let left = place.x.clamp(0, whole.Width as i32);
            let top = place.y.clamp(0, whole.Height as i32);
            let right = (place.x + place.width as i32).clamp(0, whole.Width as i32);
            let bottom = (place.y + place.height as i32).clamp(0, whole.Height as i32);
            if left >= right || top >= bottom {
                return Ok(());
            }
            let (to_x, to_y) = ((left - place.x) as u32, (top - place.y) as u32);
            self.context.CopySubresourceRegion(
                &sheet.picture,
                0,
                to_x,
                to_y,
                0,
                &seen,
                0,
                Some(&D3D11_BOX {
                    left: left as u32,
                    top: top as u32,
                    front: 0,
                    right: right as u32,
                    bottom: bottom as u32,
                    back: 1,
                }),
            );
            self.context.GenerateMips(&sheet.picture_view);
            let small = self.shrink(sheet)?;
            // Drawing makes Windows report a new picture even though nothing behind
            // the window changed. Without this, it would never come to rest.
            if !changed && small == self.last_small {
                return Ok(());
            }

            let size = [place.width as f32, place.height as f32];
            let constants = Constants {
                size,
                room: size,
                known: [
                    to_x as f32 + 0.5,
                    to_y as f32 + 0.5,
                    (right - place.x) as f32 - 0.5,
                    (bottom - place.y) as f32 - 0.5,
                ],
                look: [look.frost, look.reach, look.edge, look.split, look.splay],
                unused: [0.0; 3],
                panes: look.panes.map(|pane| pane.area),
                kinds: look
                    .panes
                    .map(|pane| [pane.radius, pane.frost, pane.edge.max(1.0), pane.reach]),
            };
            self.context.UpdateSubresource(
                &self.constants,
                0,
                None,
                (&raw const constants).cast(),
                0,
                0,
            );
            self.context.RSSetViewports(Some(&[D3D11_VIEWPORT {
                Width: size[0],
                Height: size[1],
                MaxDepth: 1.0,
                ..Default::default()
            }]));
            self.context
                .PSSetShaderResources(0, Some(&[Some(sheet.picture_view.clone())]));
            self.context
                .OMSetRenderTargets(Some(&[Some(sheet.canvas.clone())]), None);
            self.context.Draw(3, 0);
            self.chain.Present(0, DXGI_PRESENT(0)).ok()?;
            self.composition.Commit()?;
            self.last_small = small;
        }
        self.drawn = (place, look);
        Ok(())
    }

    /// Fetches the screen's picture if there is a new one.
    fn look_at_screen(&mut self) -> Result<bool> {
        let mut info = DXGI_OUTDUPL_FRAME_INFO::default();
        let mut frame = None;
        // The first picture can take a moment.
        let patience = if self.seen.is_none() { 1000 } else { 0 };
        // SAFETY: Pointers are to locals. Each picture that is acquired is released,
        // after its copy into a texture of the same size and format.
        unsafe {
            match self
                .screen
                .AcquireNextFrame(patience, &mut info, &mut frame)
            {
                Err(error) if error.code() == DXGI_ERROR_WAIT_TIMEOUT => return Ok(false),
                other => other?,
            }
            let copied = (|| {
                // Only the mouse pointer moved.
                if info.LastPresentTime == 0 && self.seen.is_some() {
                    return Ok(false);
                }
                let frame: ID3D11Texture2D = frame.as_ref().ok_or(E_FAIL)?.cast()?;
                if self.seen.is_none() {
                    let mut shape = D3D11_TEXTURE2D_DESC::default();
                    frame.GetDesc(&mut shape);
                    shape.Usage = D3D11_USAGE_DEFAULT;
                    shape.BindFlags = D3D11_BIND_SHADER_RESOURCE.0 as u32;
                    shape.CPUAccessFlags = 0;
                    shape.MiscFlags = 0;
                    self.seen = Some(texture(&self.device, &shape)?);
                }
                self.context
                    .CopyResource(self.seen.as_ref().ok_or(E_FAIL)?, &frame);
                Ok(true)
            })();
            self.screen.ReleaseFrame()?;
            copied
        }
    }

    /// Makes new pictures when the window's size has changed.
    fn fit(&mut self, place: Place) -> Result<()> {
        let fits = |sheet: &Sheet| (sheet.width, sheet.height) == (place.width, place.height);
        if self.sheet.as_ref().is_some_and(fits) {
            return Ok(());
        }
        // Nothing may refer to the old buffers while they are replaced.
        self.sheet = None;
        // SAFETY: Descriptions and results are locals.
        unsafe {
            self.context.OMSetRenderTargets(None, None);
            self.chain.ResizeBuffers(
                0,
                place.width,
                place.height,
                DXGI_FORMAT_UNKNOWN,
                DXGI_SWAP_CHAIN_FLAG(0),
            )?;
            let shape = D3D11_TEXTURE2D_DESC {
                Width: place.width,
                Height: place.height,
                // All sizes down to a single pixel.
                MipLevels: 0,
                ArraySize: 1,
                Format: FORMAT,
                SampleDesc: ONE_SAMPLE,
                Usage: D3D11_USAGE_DEFAULT,
                BindFlags: (D3D11_BIND_SHADER_RESOURCE | D3D11_BIND_RENDER_TARGET).0 as u32,
                CPUAccessFlags: 0,
                MiscFlags: D3D11_RESOURCE_MISC_GENERATE_MIPS.0 as u32,
            };
            let picture = texture(&self.device, &shape)?;
            let small = texture(
                &self.device,
                &D3D11_TEXTURE2D_DESC {
                    Width: (place.width >> SMALL).max(1),
                    Height: (place.height >> SMALL).max(1),
                    MipLevels: 1,
                    Usage: D3D11_USAGE_STAGING,
                    BindFlags: 0,
                    CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
                    MiscFlags: 0,
                    ..shape
                },
            )?;
            let mut picture_view = None;
            self.device
                .CreateShaderResourceView(&picture, None, Some(&mut picture_view))?;
            let mut canvas = None;
            let buffer: ID3D11Texture2D = self.chain.GetBuffer(0)?;
            self.device
                .CreateRenderTargetView(&buffer, None, Some(&mut canvas))?;
            self.sheet = Some(Sheet {
                width: place.width,
                height: place.height,
                picture,
                picture_view: picture_view.ok_or(E_FAIL)?,
                canvas: canvas.ok_or(E_FAIL)?,
                small,
            });
        }
        Ok(())
    }

    /// A small copy of the picture behind the window, to compare with the last one.
    fn shrink(&self, sheet: &Sheet) -> Result<Vec<u8>> {
        let row = (sheet.width >> SMALL).max(1) as usize * 4;
        let rows = (sheet.height >> SMALL).max(1) as usize;
        let mut pixels = Vec::with_capacity(row * rows);
        // SAFETY: The texture has the size of that halving. While it is mapped, each row
        // starts `RowPitch` bytes after the last and holds at least `row` bytes.
        unsafe {
            self.context.CopySubresourceRegion(
                &sheet.small,
                0,
                0,
                0,
                0,
                &sheet.picture,
                SMALL,
                None,
            );
            let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
            self.context
                .Map(&sheet.small, 0, D3D11_MAP_READ, 0, Some(&mut mapped))?;
            for y in 0..rows {
                let start = mapped.pData.cast::<u8>().add(y * mapped.RowPitch as usize);
                pixels.extend_from_slice(std::slice::from_raw_parts(start, row));
            }
            self.context.Unmap(&sheet.small, 0);
        }
        Ok(pixels)
    }
}

const ONE_SAMPLE: DXGI_SAMPLE_DESC = DXGI_SAMPLE_DESC {
    Count: 1,
    Quality: 0,
};

fn output_of(factory: &IDXGIFactory2, monitor: HMONITOR) -> Result<(IDXGIAdapter1, IDXGIOutput)> {
    // SAFETY: Both lists end with an error, which ends the search.
    unsafe {
        for adapter in (0..).map_while(|index| factory.EnumAdapters1(index).ok()) {
            for output in (0..).map_while(|index| adapter.EnumOutputs(index).ok()) {
                if output.GetDesc()?.Monitor == monitor {
                    return Ok((adapter, output));
                }
            }
        }
    }
    Err(DXGI_ERROR_NOT_FOUND.into())
}

/// The window without its frame, from the corner of `area`.
///
/// # Safety
///
/// None beyond calling Windows: any handle is accepted.
unsafe fn place_of(window: HWND, area: RECT) -> Result<Place> {
    let (mut inside, mut corner) = (RECT::default(), POINT::default());
    // SAFETY: Both structures are locals.
    unsafe {
        GetClientRect(window, &mut inside)?;
        ClientToScreen(window, &mut corner).ok()?;
    }
    Ok(Place {
        x: corner.x - area.left,
        y: corner.y - area.top,
        width: inside.right.max(1) as u32,
        height: inside.bottom.max(1) as u32,
    })
}

fn texture(device: &ID3D11Device, shape: &D3D11_TEXTURE2D_DESC) -> Result<ID3D11Texture2D> {
    let mut texture = None;
    // SAFETY: Both pointers are valid during the call.
    unsafe { device.CreateTexture2D(shape, None, Some(&mut texture)) }?;
    texture.ok_or_else(|| E_FAIL.into())
}

/// Sets everything that stays the same from picture to picture.
fn prepare_pipeline(device: &ID3D11Device, context: &ID3D11DeviceContext) -> Result<ID3D11Buffer> {
    let vertex = compile(s!("vertex"), s!("vs_5_0"))?;
    let pixel = compile(s!("pixel"), s!("ps_5_0"))?;
    let (mut vertex_shader, mut pixel_shader) = (None, None);
    let (mut sampler, mut constants) = (None, None);
    // SAFETY: The code comes from the compiler; descriptions and results are locals.
    unsafe {
        device.CreateVertexShader(&vertex, None, Some(&mut vertex_shader))?;
        device.CreatePixelShader(&pixel, None, Some(&mut pixel_shader))?;
        device.CreateSamplerState(
            &D3D11_SAMPLER_DESC {
                Filter: D3D11_FILTER_MIN_MAG_MIP_LINEAR,
                AddressU: D3D11_TEXTURE_ADDRESS_CLAMP,
                AddressV: D3D11_TEXTURE_ADDRESS_CLAMP,
                AddressW: D3D11_TEXTURE_ADDRESS_CLAMP,
                MaxLOD: f32::MAX,
                ..Default::default()
            },
            Some(&mut sampler),
        )?;
        device.CreateBuffer(
            &D3D11_BUFFER_DESC {
                ByteWidth: size_of::<Constants>() as u32,
                Usage: D3D11_USAGE_DEFAULT,
                BindFlags: D3D11_BIND_CONSTANT_BUFFER.0 as u32,
                ..Default::default()
            },
            None,
            Some(&mut constants),
        )?;
        let constants: ID3D11Buffer = constants.ok_or(E_FAIL)?;
        context.IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
        context.VSSetShader(vertex_shader.as_ref(), None);
        context.PSSetShader(pixel_shader.as_ref(), None);
        context.PSSetSamplers(0, Some(&[sampler]));
        context.PSSetConstantBuffers(0, Some(&[Some(constants.clone())]));
        Ok(constants)
    }
}

/// Windows brings the compiler, so no compiled code needs to be shipped.
fn compile(entry: PCSTR, target: PCSTR) -> Result<Vec<u8>> {
    let source = SHADER
        .replace("STRONGEST", STRONGEST)
        .replace("PANES", &PANES.to_string());
    let (mut code, mut problems): (Option<ID3DBlob>, Option<ID3DBlob>) = (None, None);
    // SAFETY: The source is passed with its length, and a blob's pointer is valid for
    // its size while the blob exists.
    unsafe {
        D3DCompile(
            source.as_ptr().cast(),
            source.len(),
            PCSTR::null(),
            None,
            None::<&ID3DInclude>,
            entry,
            target,
            D3DCOMPILE_OPTIMIZATION_LEVEL3,
            0,
            &mut code,
            Some(&mut problems),
        )
        .map_err(|error| {
            let text = problems.as_ref().map(|blob| read(blob));
            let text = text.map(|text| String::from_utf8_lossy(&text).into_owned());
            Error::new(error.code(), text.unwrap_or_default())
        })?;
        Ok(read(&code.ok_or(E_FAIL)?))
    }
}

/// # Safety
///
/// `blob` must be one that Windows made.
unsafe fn read(blob: &ID3DBlob) -> Vec<u8> {
    // SAFETY: As the caller promises.
    unsafe {
        std::slice::from_raw_parts(blob.GetBufferPointer().cast::<u8>(), blob.GetBufferSize())
            .to_vec()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_shader_compiles() -> Result<()> {
        for (entry, target) in [(s!("vertex"), s!("vs_5_0")), (s!("pixel"), s!("ps_5_0"))] {
            assert!(!compile(entry, target)?.is_empty());
        }
        Ok(())
    }

    #[test]
    fn constants_fill_whole_registers() {
        assert_eq!(size_of::<Constants>(), 64 + PANES * 32);
    }
}
