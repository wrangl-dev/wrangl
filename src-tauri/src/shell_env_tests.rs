use super::shell_env::{merge_paths, path_from_output, shell_path};

#[test]
fn finds_the_path_between_the_markers_despite_startup_noise() {
    let out = "Welcome!\n__WRANGL_PATH_START__/a:/b__WRANGL_PATH_END__\nbye";
    assert_eq!(path_from_output(out), Some("/a:/b"));
    assert_eq!(path_from_output("no markers"), None);
    assert_eq!(
        path_from_output("__WRANGL_PATH_START____WRANGL_PATH_END__"),
        None
    );
}

#[test]
fn the_shell_path_comes_first_and_nothing_is_lost_or_doubled() {
    assert_eq!(
        merge_paths(
            "/Users/me/.nvm/bin:/opt/homebrew/bin:/usr/bin",
            "/usr/bin:/bin:/usr/sbin"
        ),
        "/Users/me/.nvm/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin"
    );
    assert_eq!(merge_paths("", "/usr/bin"), "/usr/bin");
}

#[cfg(unix)]
#[test]
fn a_real_login_shell_reports_its_path() {
    let path = shell_path("/bin/sh").expect("a PATH from /bin/sh");
    assert!(path
        .split(':')
        .any(|dir| dir == "/bin" || dir == "/usr/bin"));
}

#[test]
fn a_shell_that_cannot_start_gives_nothing() {
    assert_eq!(shell_path("/definitely/not/a/shell"), None);
}
