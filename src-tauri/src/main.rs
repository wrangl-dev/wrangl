// Hide the extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Agents start this same executable as their Robinhood Chain tool server.
    if std::env::args().any(|a| a == wrangl_lib::chain::mcp::MCP_FLAG) {
        if let Err(e) = wrangl_lib::chain::mcp::run_stdio() {
            eprintln!("wrangl --mcp: {e}");
            std::process::exit(1);
        }
        return;
    }
    // Opened from the Dock or Finder, the app has a bare PATH and agents cannot find npx.
    wrangl_lib::shell_env::start_loading();
    wrangl_lib::run();
}
