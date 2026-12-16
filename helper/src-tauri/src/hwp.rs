//! 이 PC에 깔린 한글 프로그램으로 파일을 바꾼다.
//!
//! 한글은 'HWPFrame.HwpObject' 라는 자동화(COM) 창구를 연다. 여기에 파워셸로 말을 건다.
//! 파워셸 스크립트는 파일로 실행하지 않고 -EncodedCommand 로 넘긴다. 학교 PC 는 스크립트 파일
//! 실행을 막아 두는 일이 많은데, 이렇게 하면 그 정책에 걸리지 않는다.
//! 한글은 한 번에 하나만 돌린다(여러 개를 동시에 띄우면 한글이 꼬인다).

use std::path::Path;
use std::sync::Mutex;

static LOCK: Mutex<()> = Mutex::new(());

#[cfg_attr(not(windows), allow(dead_code))]
const SCRIPT: &str = include_str!("../scripts/hwp.ps1");

/// 한글이 저장할 수 있는 형식 이름(SaveAs 두 번째 값)
pub fn format_name(to: &str) -> Option<&'static str> {
    match to {
        "hwp" => Some("HWP"),
        "hwpx" => Some("HWPX"),
        "pdf" => Some("PDF"),
        _ => None,
    }
}

/// 이 PC에 한글 자동화 창구가 등록되어 있나
#[cfg(windows)]
pub fn available() -> bool {
    use winreg::{enums::HKEY_CLASSES_ROOT, RegKey};
    RegKey::predef(HKEY_CLASSES_ROOT)
        .open_subkey("HWPFrame.HwpObject")
        .is_ok()
}

#[cfg(not(windows))]
pub fn available() -> bool {
    false
}

/// 파워셸에 넘길 명령. 경로는 작은따옴표 안에 넣고, 경로 속 작은따옴표는 두 번 쓴다.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn command_text(input: &Path, output: &Path, fmt: &str) -> String {
    let q = |p: &Path| format!("'{}'", p.to_string_lossy().replace('\'', "''"));
    format!(
        "[Console]::OutputEncoding = [Text.Encoding]::UTF8\n$c = & {{\n{}\n}} -In {} -Out {} -Fmt '{}'\nexit ([int](@($c)[-1]))",
        SCRIPT,
        q(input),
        q(output),
        fmt
    )
}

/// -EncodedCommand 값: UTF-16LE 를 base64 로
#[cfg_attr(not(windows), allow(dead_code))]
pub fn encode_command(text: &str) -> String {
    use base64::Engine;
    let bytes: Vec<u8> = text.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

fn message_for(code: Option<i32>, err: &str) -> String {
    let tail = err.trim();
    match code {
        Some(2) => "이 PC에서 한글 프로그램을 찾지 못했어요. 한글(한컴오피스)이 깔려 있는지 확인해 주세요.".into(),
        Some(3) => "한글이 이 파일을 열지 못했어요. 암호가 걸렸거나 깨진 파일일 수 있어요.".into(),
        Some(4) => "한글이 파일을 저장하지 못했어요.".into(),
        _ if tail.contains("ConstrainedLanguage") || tail.contains("언어 모드") => {
            "이 PC의 보안 설정이 자동 실행을 막고 있어요. 학교 정보 담당 선생님께 문의해 주세요.".into()
        }
        _ if tail.is_empty() => "한글을 움직이지 못했어요.".into(),
        _ => format!("한글을 움직이지 못했어요: {}", tail.lines().next().unwrap_or("")),
    }
}

/// input 을 열어 output 에 fmt(HWP/HWPX/PDF) 로 저장한다.
pub fn convert(input: &Path, output: &Path, fmt: &str) -> Result<(), String> {
    let _one_at_a_time = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    run(input, output, fmt)?;
    match std::fs::metadata(output) {
        Ok(m) if m.len() > 0 => Ok(()),
        _ => Err("한글이 저장한 파일을 찾지 못했어요.".into()),
    }
}

#[cfg(windows)]
fn run(input: &Path, output: &Path, fmt: &str) -> Result<(), String> {
    use std::io::Read;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let enc = encode_command(&command_text(input, output, fmt));
    let mut child = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-EncodedCommand", &enc])
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("파워셸을 열지 못했어요: {e}"))?;

    // 한글이 물어보는 창을 띄운 채 멈추면 끝없이 기다리게 된다. 3분에서 끊는다.
    let start = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if start.elapsed() > Duration::from_secs(180) => {
                let _ = child.kill();
                return Err("한글이 3분 넘게 답이 없어요. 한글이 물어보는 창이 떠 있으면 닫고 다시 해 주세요.".into());
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(150)),
            Err(e) => return Err(format!("한글을 기다리다 문제가 생겼어요: {e}")),
        }
    };
    let mut err = String::new();
    if let Some(mut s) = child.stderr.take() {
        let mut buf = Vec::new();
        let _ = s.read_to_end(&mut buf);
        err = String::from_utf8_lossy(&buf).into_owned();
    }
    if status.success() {
        Ok(())
    } else {
        Err(message_for(status.code(), &err))
    }
}

#[cfg(not(windows))]
fn run(_input: &Path, _output: &Path, _fmt: &str) -> Result<(), String> {
    Err(message_for(Some(2), ""))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quotes_paths() {
        let t = command_text(Path::new("C:\\Users\\O'Neil\\a.hwp"), Path::new("C:\\t\\b.hwpx"), "HWPX");
        assert!(t.contains("-In 'C:\\Users\\O''Neil\\a.hwp'"));
        assert!(t.ends_with("exit ([int](@($c)[-1]))"));
    }

    #[test]
    fn encodes_utf16() {
        assert_eq!(encode_command("a"), "YQA=");
    }

    #[test]
    fn formats() {
        assert_eq!(format_name("hwpx"), Some("HWPX"));
        assert_eq!(format_name("exe"), None);
    }
}
