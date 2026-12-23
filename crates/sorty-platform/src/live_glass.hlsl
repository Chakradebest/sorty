// The window as one sheet of glass over the picture behind it. The same optics as
// src/components/lens.ts, which explains them.
Texture2D behind : register(t0);
SamplerState smooth : register(s0);

cbuffer Look : register(b0) {
    float2 size;     // of the window, in pixels
    float2 room;     // of the texture, in pixels
    float4 known;    // the part of it that has a picture: left, top, right, bottom
    float frost;     // blur, in pixels
    float reach;     // how far the edge bends, in pixels
    float edge;      // width of the curved edge, in pixels
    float split;     // how much further blue bends than green
    float splay;     // from 0 to 1
    float3 unused;
    float4 panes[PANES];  // left, top, right, bottom of smaller sheets on top
    float4 kinds[PANES];  // their corner radius, frost, edge and reach
};

float4 vertex(uint id : SV_VertexID) : SV_Position {
    float2 corner = float2((id << 1) & 2, id & 2);
    return float4(corner * float2(2, -2) + float2(-1, 1), 0, 1);
}

// How strongly light bends at this share of the curved edge, from 0 (outermost) to 1.
float curve(float share) {
    if (share >= 1) return 0;
    float t = max(share, 0.002);
    float rest = 1 - pow(1 - t, 4);
    float incoming = atan(pow(1 - t, 3) / pow(rest, 0.75));
    float inside = asin(sin(incoming) / 1.5);
    return pow(rest, 0.25) * tan(incoming - inside) / STRONGEST;
}

float3 look(float2 at, float frost) {
    if (frost < 0.5) return behind.SampleLevel(smooth, clamp(at, known.xy, known.zw) / room, 0).rgb;
    // A spiral of samples, each already averaged over the gap to its neighbors.
    const int SAMPLES = 20;
    float level = max(0, log2(frost * 0.75));
    float3 sum = 0;
    float weights = 0;
    for (int i = 0; i < SAMPLES; i++) {
        float far = sqrt((i + 0.5) / SAMPLES) * 2;
        float angle = i * 2.39996;
        float weight = exp(-far * far / 2);
        float2 from = at + float2(cos(angle), sin(angle)) * far * frost;
        sum += behind.SampleLevel(smooth, clamp(from, known.xy, known.zw) / room, level).rgb * weight;
        weights += weight;
    }
    return sum / weights;
}

float4 pixel(float4 position : SV_Position) : SV_Target {
    float2 at = position.xy;
    float2 fromCenter = at - size / 2;
    float2 toEdge = size / 2 - abs(fromCenter);
    float depth = min(toEdge.x, toEdge.y);
    // Straight in from the edges, turning evenly at the corners and toward the middle.
    float2 near = pow(saturate(1 - toEdge / edge), 2) * sign(fromCenter);
    float2 normal = normalize(near + fromCenter / size * 0.12 + 0.00001);
    float inner = min(size.x, size.y) / 2;
    float spread = splay * 0.55 * pow(saturate(1 - depth / inner), 1.5);
    float2 shift = normal * max(curve(depth / edge), spread) * reach;
    float blur = frost;

    for (int i = 0; i < PANES; i++) {
        float2 half_ = (panes[i].zw - panes[i].xy) / 2;
        if (half_.x <= 0) continue;
        float2 from = at - panes[i].xy - half_;
        float2 corner = abs(from) - half_ + kinds[i].x;
        float2 out_ = max(corner, 0);
        float within = kinds[i].x - length(out_) - min(max(corner.x, corner.y), 0);
        if (within <= -1) continue;
        blur = lerp(blur, max(frost, kinds[i].y), saturate(within + 1));
        float2 away = any(out_ > 0) ? out_ / length(out_) : float2(corner.x > corner.y, corner.x <= corner.y);
        shift += away * sign(from) * curve(max(within, 0) / kinds[i].z) * kinds[i].w;
    }

    float3 color;
    if (length(shift) * split < 0.4) {
        color = look(at - shift, blur);
    } else {
        color.r = look(at - shift * (1 - split), blur).r;
        color.g = look(at - shift, blur).g;
        color.b = look(at - shift * (1 + split), blur).b;
    }
    float gray = dot(color, float3(0.2126, 0.7152, 0.0722));
    return float4(saturate(lerp(gray.xxx, color, 1.25)), 1);
}
