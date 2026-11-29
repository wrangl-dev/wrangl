//! The user's PATH for a desktop app.
//!
//! On macOS (and Linux desktops), an app opened from the Dock, Finder or a menu gets a bare PATH
//! such as `/usr/bin:/bin:/usr/sbin:/sbin`, not the one the user's shell builds. Agents run
//! through `npx`, `node` or `uvx`, which usually live in folders only the shell adds (nvm,
//! Homebrew, `~/.local/bin`). So Wrangl asks the user's login shell for its PATH once, in the
//! background at start, and gives that PATH to the agents it looks up and runs.

use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::{mpsc, LazyLock};
use std::time::Duration;

const START: &str = "__WRANGL_PATH_START__";
const END: &str = "__WRANGL_PATH_END__";
/// A shell whose startup files hang must not keep the app from opening.
const TIMEOUT: Duration = Duration::from_secs(5);

/// The PATH printed between the markers. Shell startup files may print other text around it.
#[must_use]
pub fn path_from_output(output: &str) -> Option<&str> {
    let start = output.find(START)? + START.len();
    let len = output[start..].find(END)?;
    let path = output[start..start + len].trim();
    (!path.is_empty()).then_some(path)
}

/// The shell's entries first, then any entry of `current` the shell lacks, each once.
#[must_use]
pub fn merge_paths(shell: &str, current: &str) -> String {
    let mut seen = std::collections::HashSet::new();
    shell
        .split(':')
        .chain(current.split(':'))
        .filter(|dir| !dir.is_empty() && seen.insert(*dir))
        .collect::<Vec<_>>()
        .join(":")
}

/// Ask `shell` (as an interactive login shell, so nvm and similar setups load) for its PATH.
#[must_use]
pub fn shell_path(shell: &str) -> Option<String> {
    let script = format!("printf '%s%s%s' '{START}' \"$PATH\" '{END}'");
    let mut child = Command::new(shell)
        .args(["-ilc", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdout = child.stdout.take()?;
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut out = String::new();
        let _ = stdout.read_to_string(&mut out);
        let _ = tx.send(out);
    });
    let output = rx.recv_timeout(TIMEOUT).ok();
    let _ = child.kill();
    let _ = child.wait();
    path_from_output(&output?).map(str::to_string)
}

/// This process's PATH with the login shell's entries in front. Windows apps already get the
/// user's PATH, so there it is the process PATH unchanged.
static USER_PATH: LazyLock<String> = LazyLock::new(|| {
    let current = std::env::var("PATH").unwrap_or_default();
    if cfg!(windows) {
        return current;
    }
    let shell = std::env::var("SHELL")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "/bin/sh".into());
    match shell_path(&shell) {
        Some(path) => merge_paths(&path, &current),
        None => current,
    }
});

/// Start reading the login shell's PATH in the background, so the window opens without waiting.
pub fn start_loading() {
    std::thread::spawn(|| LazyLock::force(&USER_PATH));
}

/// The PATH agents run with and are looked up in. Waits for the login shell the first time.
#[must_use]
pub fn user_path() -> &'static str {
    &USER_PATH
}
