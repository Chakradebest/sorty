fn main() {
    println!("cargo:rerun-if-changed=app.manifest");
    // Tauri exposes every registered command to every window unless the app
    // manifest lists them. Listing them makes each one require a capability.
    let manifest = tauri_build::AppManifest::new().commands(&[
        "activity_page",
        "activity_undo",
        "data_clear",
        "destination_pick",
        "destinations_recent",
        "duplicates_cancel",
        "duplicates_find",
        "duplicates_trash",
        "file_decide",
        "file_move",
        "file_open",
        "file_rename",
        "file_reveal",
        "file_trash",
        "file_types",
        "files_ids",
        "files_move",
        "files_page",
        "files_groups",
        "folder_sizes",
        "folder_sizes_stop",
        "files_summary",
        "files_trash",
        "folder_add",
        "folder_add_confirmed",
        "folder_remove",
        "folder_rescan",
        "folder_set_subfolders",
        "folders_list",
        "icon_get",
        "icon_set",
        "memory_save",
        "name_check",
        "recovery_report",
        "redo",
        "review_queue",
        "rule_delete",
        "rule_save",
        "rules_apply",
        "rules_list",
        "rules_plan",
        "settings_get",
        "settings_set",
        "subfolders",
        "text_preview",
        "undo",
        "wallpaper_get",
        "live_glass",
    ]);
    let windows = tauri_build::WindowsAttributes::new().app_manifest(include_str!("app.manifest"));
    let attributes = tauri_build::Attributes::new()
        .app_manifest(manifest)
        .windows_attributes(windows);
    if let Err(error) = tauri_build::try_build(attributes) {
        panic!("failed to prepare the Tauri build: {error:#}");
    }
}
