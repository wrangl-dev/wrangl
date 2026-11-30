//! End-to-end chat tests against `tests/fake-agent.mjs` (needs Node on PATH).

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use serde_json::Value;
use tokio::sync::mpsc;

use super::install::{find_program, CommandLine};
use super::session::{AgentEvent, AgentSessions};

fn fake_agent(env: &[(&str, &str)]) -> Option<CommandLine> {
    let node = find_program("node", std::env::var_os("PATH").as_deref(), cfg!(windows))?;
    let script = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fake-agent.mjs");
    Some(CommandLine {
        program: node,
        args: vec![script.to_string_lossy().into_owned()],
        env: env
            .iter()
            .map(|(k, v)| ((*k).to_string(), (*v).to_string()))
            .collect::<BTreeMap<_, _>>(),
    })
}

fn start(
    sessions: &AgentSessions,
    line: CommandLine,
) -> (String, mpsc::UnboundedReceiver<AgentEvent>) {
    start_resuming(sessions, line, None)
}

fn start_resuming(
    sessions: &AgentSessions,
    line: CommandLine,
    resume: Option<&str>,
) -> (String, mpsc::UnboundedReceiver<AgentEvent>) {
    let (tx, rx) = mpsc::unbounded_channel();
    let id = sessions.start(
        line,
        std::env::temp_dir(),
        vec![],
        resume.map(str::to_string),
        Arc::new(move |e| {
            let _ = tx.send(e);
        }),
    );
    (id, rx)
}

async fn next_matching(
    rx: &mut mpsc::UnboundedReceiver<AgentEvent>,
    seen: &mut Vec<AgentEvent>,
    want: impl Fn(&AgentEvent) -> bool,
) -> AgentEvent {
    loop {
        let event = tokio::time::timeout(Duration::from_secs(30), rx.recv())
            .await
            .unwrap_or_else(|_| panic!("timed out; events so far: {seen:#?}"))
            .unwrap_or_else(|| panic!("channel closed; events so far: {seen:#?}"));
        seen.push(event.clone());
        if want(&event) {
            return event;
        }
    }
}

fn chunk_text(event: &AgentEvent) -> Option<&str> {
    match event {
        AgentEvent::Update { update } if update["sessionUpdate"] == "agent_message_chunk" => {
            update["content"]["text"].as_str()
        }
        _ => None,
    }
}

#[tokio::test]
async fn a_prompt_streams_asks_permission_and_ends_the_turn() {
    let Some(line) = fake_agent(&[]) else {
        eprintln!("node not found; skipping");
        return;
    };
    let sessions = AgentSessions::default();
    let (id, mut rx) = start(&sessions, line);
    let mut seen = vec![];
    next_matching(
        &mut rx,
        &mut seen,
        |e| matches!(e, AgentEvent::Status { state } if state == "ready"),
    )
    .await;

    sessions.prompt(&id, "list files".into(), vec![]).unwrap();
    next_matching(&mut rx, &mut seen, |e| chunk_text(e) == Some("hello")).await;

    let AgentEvent::Permission {
        request_id,
        tool_call,
        options,
    } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::Permission { .. })
    })
    .await
    else {
        unreachable!()
    };
    assert_eq!(tool_call["title"], "Run ls");
    assert_eq!(options.as_array().map(Vec::len), Some(2));

    sessions
        .respond_permission(&id, &request_id, Some("allow".into()))
        .unwrap();
    next_matching(&mut rx, &mut seen, |e| chunk_text(e) == Some("chose allow")).await;
    let AgentEvent::TurnEnd { stop_reason } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::TurnEnd { .. })
    })
    .await
    else {
        unreachable!()
    };
    assert_eq!(stop_reason, Value::from("end_turn"));

    // A second answer (a double click, a card still on screen) finds nothing and is no error.
    sessions.respond_permission(&id, &request_id, None).unwrap();
    sessions.stop(&id);
    next_matching(&mut rx, &mut seen, |e| matches!(e, AgentEvent::Exit { .. })).await;
    assert!(sessions.is_empty());
}

#[tokio::test]
async fn refusing_permission_and_cancelling_a_turn() {
    let Some(line) = fake_agent(&[]) else {
        return;
    };
    let sessions = AgentSessions::default();
    let (id, mut rx) = start(&sessions, line);
    let mut seen = vec![];
    next_matching(
        &mut rx,
        &mut seen,
        |e| matches!(e, AgentEvent::Status { state } if state == "ready"),
    )
    .await;

    sessions.prompt(&id, "go".into(), vec![]).unwrap();
    let AgentEvent::Permission { request_id, .. } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::Permission { .. })
    })
    .await
    else {
        unreachable!()
    };
    sessions.respond_permission(&id, &request_id, None).unwrap();
    next_matching(&mut rx, &mut seen, |e| {
        chunk_text(e) == Some("chose cancelled")
    })
    .await;
    next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::TurnEnd { .. })
    })
    .await;

    sessions.prompt(&id, "wait".into(), vec![]).unwrap();
    next_matching(&mut rx, &mut seen, |e| chunk_text(e) == Some("waiting")).await;
    sessions.cancel(&id).unwrap();
    let AgentEvent::TurnEnd { stop_reason } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::TurnEnd { .. })
    })
    .await
    else {
        unreachable!()
    };
    assert_eq!(stop_reason, Value::from("cancelled"));
    sessions.stop(&id);
}

#[tokio::test]
async fn stopping_a_turn_withdraws_its_open_question() {
    let Some(line) = fake_agent(&[]) else {
        return;
    };
    let sessions = AgentSessions::default();
    let (id, mut rx) = start(&sessions, line);
    let mut seen = vec![];
    next_matching(
        &mut rx,
        &mut seen,
        |e| matches!(e, AgentEvent::Status { state } if state == "ready"),
    )
    .await;

    sessions.prompt(&id, "go".into(), vec![]).unwrap();
    let AgentEvent::Permission { request_id, .. } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::Permission { .. })
    })
    .await
    else {
        unreachable!()
    };
    // Stop while the card is open: the agent gets its question answered as cancelled and ends.
    sessions.cancel(&id).unwrap();
    next_matching(&mut rx, &mut seen, |e| {
        chunk_text(e) == Some("chose cancelled")
    })
    .await;
    let AgentEvent::TurnEnd { stop_reason } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::TurnEnd { .. })
    })
    .await
    else {
        unreachable!()
    };
    assert_eq!(stop_reason, Value::from("cancelled"));

    // A late click on that card is not an error.
    sessions
        .respond_permission(&id, &request_id, Some("allow".into()))
        .unwrap();
    assert!(
        sessions
            .respond_permission("nope", &request_id, None)
            .is_err(),
        "an unknown chat is still an error"
    );
    sessions.stop(&id);
}

#[tokio::test]
async fn sign_in_is_asked_for_then_the_session_opens() {
    let Some(line) = fake_agent(&[("FAKE_AUTH", "1")]) else {
        return;
    };
    let sessions = AgentSessions::default();
    let (id, mut rx) = start(&sessions, line);
    let mut seen = vec![];
    let AgentEvent::AuthRequired { methods, .. } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::AuthRequired { .. })
    })
    .await
    else {
        unreachable!()
    };
    assert_eq!(methods[0]["id"], "fake-login");
    sessions.authenticate(&id, "fake-login".into()).unwrap();
    next_matching(
        &mut rx,
        &mut seen,
        |e| matches!(e, AgentEvent::Status { state } if state == "ready"),
    )
    .await;
    sessions.stop(&id);
}

#[tokio::test]
async fn an_agent_that_cannot_start_reports_exit() {
    let sessions = AgentSessions::default();
    let (_id, mut rx) = start(
        &sessions,
        CommandLine {
            program: PathBuf::from("definitely-not-an-agent-binary"),
            args: vec![],
            env: BTreeMap::new(),
        },
    );
    let mut seen = vec![];
    let AgentEvent::Exit { message } =
        next_matching(&mut rx, &mut seen, |e| matches!(e, AgentEvent::Exit { .. })).await
    else {
        unreachable!()
    };
    assert!(message.is_some());
    assert!(sessions.is_empty());
}

#[tokio::test]
async fn sign_in_asked_by_a_prompt_then_the_next_prompt_works() {
    let Some(line) = fake_agent(&[("FAKE_AUTH", "prompt")]) else {
        return;
    };
    let sessions = AgentSessions::default();
    let (id, mut rx) = start(&sessions, line);
    let mut seen = vec![];
    next_matching(
        &mut rx,
        &mut seen,
        |e| matches!(e, AgentEvent::Status { state } if state == "ready"),
    )
    .await;

    sessions.prompt(&id, "hi".into(), vec![]).unwrap();
    next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::AuthRequired { .. })
    })
    .await;
    sessions.authenticate(&id, "fake-login".into()).unwrap();
    next_matching(
        &mut rx,
        &mut seen,
        |e| matches!(e, AgentEvent::Status { state } if state == "ready"),
    )
    .await;

    sessions.prompt(&id, "hi".into(), vec![]).unwrap();
    next_matching(&mut rx, &mut seen, |e| chunk_text(e) == Some("hello")).await;
    sessions.stop(&id);
}

#[tokio::test]
async fn after_a_terminal_sign_in_the_prompt_works_without_authenticate() {
    let creds = std::env::temp_dir().join(format!("wrangl-fake-creds-{}", uuid::Uuid::new_v4()));
    let creds_path = creds.to_string_lossy().into_owned();
    let Some(line) = fake_agent(&[("FAKE_AUTH", "terminal"), ("FAKE_AUTH_FILE", &creds_path)])
    else {
        return;
    };
    let sessions = AgentSessions::default();
    let (id, mut rx) = start(&sessions, line);
    let mut seen = vec![];
    next_matching(
        &mut rx,
        &mut seen,
        |e| matches!(e, AgentEvent::Status { state } if state == "ready"),
    )
    .await;

    sessions.prompt(&id, "hi".into(), vec![]).unwrap();
    next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::AuthRequired { .. })
    })
    .await;

    // What the agent's own login screen does, then the chat reports it finished.
    std::fs::write(&creds, "signed in").unwrap();
    sessions.authenticate(&id, "fake-terminal".into()).unwrap();
    next_matching(
        &mut rx,
        &mut seen,
        |e| matches!(e, AgentEvent::Status { state } if state == "ready"),
    )
    .await;

    sessions.prompt(&id, "hi".into(), vec![]).unwrap();
    next_matching(&mut rx, &mut seen, |e| chunk_text(e) == Some("hello")).await;
    assert!(
        !seen.iter().any(|e| matches!(e, AgentEvent::Error { .. })),
        "no error after a terminal sign-in: {seen:#?}"
    );
    sessions.stop(&id);
    let _ = std::fs::remove_file(&creds);
}

#[test]
fn only_terminal_methods_skip_authenticate() {
    use super::session::is_terminal_method;
    let methods = serde_json::json!([
        { "id": "api-key", "name": "Key" },
        { "type": "terminal", "id": "claude-ai-login", "name": "Claude Subscription" }
    ]);
    assert!(is_terminal_method(&methods, "claude-ai-login"));
    assert!(!is_terminal_method(&methods, "api-key"));
    assert!(!is_terminal_method(&methods, "nope"));
    assert!(!is_terminal_method(&Value::Null, "claude-ai-login"));
}

#[test]
fn a_terminal_sign_in_runs_the_agent_with_the_method_arguments() {
    use super::session::terminal_login;
    let line = CommandLine {
        program: PathBuf::from("npx.cmd"),
        args: vec!["-y".into(), "agent@1".into()],
        env: BTreeMap::from([("A".to_string(), "1".to_string())]),
    };
    let methods = serde_json::json!([
        { "id": "api-key", "name": "Key" },
        { "type": "terminal", "id": "login", "name": "Log in", "args": ["--login"], "env": { "B": "2" } }
    ]);
    let login = terminal_login(&line, &methods, "login").unwrap();
    assert_eq!(login.program, PathBuf::from("npx.cmd"));
    assert_eq!(login.args, vec!["-y", "agent@1", "--login"]);
    assert_eq!(login.env.get("A").map(String::as_str), Some("1"));
    assert_eq!(login.env.get("B").map(String::as_str), Some("2"));

    assert!(terminal_login(&line, &methods, "api-key")
        .unwrap_err()
        .contains("not a terminal"));
    assert!(terminal_login(&line, &methods, "nope").is_err());
    assert!(terminal_login(&line, &Value::Null, "login").is_err());
}

async fn opened_session(
    env: &[(&str, &str)],
    resume: Option<&str>,
) -> Option<(String, bool, Vec<AgentEvent>)> {
    let line = fake_agent(env)?;
    let sessions = AgentSessions::default();
    let (_, mut rx) = start_resuming(&sessions, line, resume);
    let mut seen = vec![];
    let AgentEvent::Session {
        agent_session_id,
        resumed,
    } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::Session { .. })
    })
    .await
    else {
        unreachable!()
    };
    sessions.stop_all();
    Some((agent_session_id, resumed, seen))
}

#[tokio::test]
async fn a_new_chat_reports_the_agent_session_to_save() {
    let Some((id, resumed, _)) = opened_session(&[], None).await else {
        eprintln!("node not found; skipping");
        return;
    };
    assert_eq!((id.as_str(), resumed), ("s1", false));
}

#[tokio::test]
async fn an_agent_that_can_load_continues_the_earlier_session() {
    let Some((id, resumed, seen)) = opened_session(&[("FAKE_LOAD", "1")], Some("old-1")).await
    else {
        eprintln!("node not found; skipping");
        return;
    };
    assert_eq!((id.as_str(), resumed), ("old-1", true));
    // The agent replays the conversation while loading; the UI decides what to do with it.
    assert!(seen.iter().any(|e| chunk_text(e) == Some("replayed")));
}

#[tokio::test]
async fn an_agent_that_cannot_load_gets_a_new_session() {
    let Some((id, resumed, _)) = opened_session(&[], Some("old-1")).await else {
        eprintln!("node not found; skipping");
        return;
    };
    assert_eq!((id.as_str(), resumed), ("s1", false));
}

#[tokio::test]
async fn a_session_the_agent_forgot_falls_back_to_a_new_one() {
    let Some((id, resumed, _)) = opened_session(&[("FAKE_LOAD", "1")], Some("gone")).await else {
        eprintln!("node not found; skipping");
        return;
    };
    assert_eq!((id.as_str(), resumed), ("s1", false));
}

#[tokio::test]
async fn mentioned_files_reach_the_agent_as_resource_links() {
    let Some(line) = fake_agent(&[]) else {
        eprintln!("node not found; skipping");
        return;
    };
    let sessions = AgentSessions::default();
    let (id, mut rx) = start(&sessions, line);
    let mut seen = vec![];
    next_matching(
        &mut rx,
        &mut seen,
        |e| matches!(e, AgentEvent::Status { state } if state == "ready"),
    )
    .await;
    sessions
        .prompt(
            &id,
            "look at this".into(),
            vec![("src/App.tsx".into(), "file:///work/src/App.tsx".into())],
        )
        .unwrap();
    next_matching(&mut rx, &mut seen, |e| {
        chunk_text(e) == Some("links: src/App.tsx file:///work/src/App.tsx")
    })
    .await;
    sessions.stop(&id);
}

#[tokio::test]
async fn config_options_arrive_on_open_and_change_on_request() {
    let Some(line) = fake_agent(&[("FAKE_CONFIG", "1")]) else {
        eprintln!("node not found; skipping");
        return;
    };
    let sessions = AgentSessions::default();
    let (id, mut rx) = start(&sessions, line);
    let mut seen = vec![];
    let AgentEvent::Config { options, modes } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::Config { .. })
    })
    .await
    else {
        unreachable!()
    };
    assert_eq!(options[0]["id"], "model");
    assert_eq!(options[0]["currentValue"], "fast");
    assert_eq!(modes["currentModeId"], "ask");
    assert_eq!(modes["availableModes"][1]["id"], "bypass");

    sessions
        .set_config(&id, "model".into(), &Value::String("smart".into()))
        .unwrap();
    let changed = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::Update { update } if update["sessionUpdate"] == "config_option_update")
    })
    .await;
    let AgentEvent::Update { update } = changed else {
        unreachable!()
    };
    assert_eq!(update["configOptions"][0]["currentValue"], "smart");

    sessions.set_mode(&id, "bypass".into()).unwrap();
    let switched = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::Update { update } if update["sessionUpdate"] == "current_mode_update")
    })
    .await;
    let AgentEvent::Update { update } = switched else {
        unreachable!()
    };
    assert_eq!(update["currentModeId"], "bypass");

    // An option the agent does not have is reported, and the session keeps working.
    sessions
        .set_config(&id, "nope".into(), &Value::String("x".into()))
        .unwrap();
    next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::Error { .. })
    })
    .await;
    assert!(sessions
        .set_config(&id, "model".into(), &Value::Null)
        .is_err());
    sessions.stop(&id);
}

#[tokio::test]
async fn an_agent_without_options_reports_none() {
    let Some(line) = fake_agent(&[]) else {
        eprintln!("node not found; skipping");
        return;
    };
    let sessions = AgentSessions::default();
    let (id, mut rx) = start(&sessions, line);
    let mut seen = vec![];
    let AgentEvent::Config { options, modes } = next_matching(&mut rx, &mut seen, |e| {
        matches!(e, AgentEvent::Config { .. })
    })
    .await
    else {
        unreachable!()
    };
    assert!(options.is_null());
    assert!(modes.is_null());
    sessions.stop(&id);
}
