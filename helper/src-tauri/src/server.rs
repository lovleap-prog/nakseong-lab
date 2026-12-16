//! 학교 앱(웹)이 말을 거는 창구. 이 PC 안(127.0.0.1)에서만 열린다.
//!
//! - GET  /ping                 → 도우미가 켜져 있는지, 한글이 있는지
//! - POST /hwp/convert?from=hwp&to=hwpx   (본문: 파일 그대로) → 바꾼 파일
//!
//! 아무 웹사이트나 이 창구를 쓰지 못하게, 브라우저가 붙여 보내는 Origin(어느 사이트에서 왔는지)을
//! 보고 학교 앱 주소에서 온 요청만 받는다. 브라우저는 Origin 을 바꿔 보낼 수 없다.

use std::io::Read;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use tiny_http::{Header, Method, Request, Response, Server};

use crate::hwp;

pub const PORT: u16 = 41731;
const MAX_BODY: u64 = 300 * 1024 * 1024;

/// 학교 앱 주소. 개발할 때 쓰는 이 PC 안 주소도 받는다.
pub fn origin_allowed(origin: &str) -> bool {
    origin == "https://lovleap-prog.github.io"
        || origin.starts_with("http://localhost:")
        || origin.starts_with("http://127.0.0.1:")
}

static STATE: OnceLock<Mutex<Result<(), String>>> = OnceLock::new();

/// 창구가 열렸는지. 열지 못했으면 그 까닭.
pub fn state() -> Result<(), String> {
    STATE
        .get()
        .map(|m| m.lock().map(|g| g.clone()).unwrap_or(Ok(())))
        .unwrap_or_else(|| Err("아직 여는 중이에요.".into()))
}

pub fn start() {
    let cell = STATE.get_or_init(|| Mutex::new(Err("아직 여는 중이에요.".into())));
    match Server::http(("127.0.0.1", PORT)) {
        Ok(server) => {
            *cell.lock().unwrap() = Ok(());
            std::thread::spawn(move || {
                for req in server.incoming_requests() {
                    std::thread::spawn(move || handle(req));
                }
            });
        }
        Err(e) => {
            *cell.lock().unwrap() = Err(format!(
                "{PORT}번 통로를 열지 못했어요. 도우미가 이미 켜져 있거나 다른 프로그램이 쓰고 있어요. ({e})"
            ));
        }
    }
}

fn header(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("header")
}

fn cors(origin: &str) -> Vec<Header> {
    vec![
        header("Access-Control-Allow-Origin", origin),
        header("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
        header("Access-Control-Allow-Headers", "Content-Type, X-File-Name"),
        // 공개 사이트가 이 PC 안 주소로 말을 걸 때 크롬이 묻는 허락(사설망 접근)
        header("Access-Control-Allow-Private-Network", "true"),
        header("Access-Control-Max-Age", "600"),
        header("Vary", "Origin"),
    ]
}

fn json(status: u16, origin: &str, body: serde_json::Value) -> Response<std::io::Cursor<Vec<u8>>> {
    let mut r = Response::from_data(body.to_string().into_bytes()).with_status_code(status);
    r.add_header(header("Content-Type", "application/json; charset=utf-8"));
    for h in cors(origin) {
        r.add_header(h);
    }
    r
}

fn error(status: u16, origin: &str, msg: &str) -> Response<std::io::Cursor<Vec<u8>>> {
    json(status, origin, serde_json::json!({ "error": msg }))
}

pub fn ping_body() -> serde_json::Value {
    serde_json::json!({
        "app": "bakkum-helper",
        "version": env!("CARGO_PKG_VERSION"),
        "hwp": hwp::available(),
        "can": ["hwp:hwpx", "hwp:pdf", "hwpx:hwp", "hwpx:pdf"],
    })
}

fn query(url: &str, key: &str) -> Option<String> {
    let q = url.split_once('?')?.1;
    q.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=')?;
        (k == key).then(|| v.to_ascii_lowercase())
    })
}

fn handle(mut req: Request) {
    let origin = req
        .headers()
        .iter()
        .find(|h| h.field.equiv("Origin"))
        .map(|h| h.value.as_str().to_string())
        .unwrap_or_default();
    if !origin_allowed(&origin) {
        let _ = req.respond(Response::from_string("forbidden").with_status_code(403));
        return;
    }
    let url = req.url().to_string();
    let path = url.split('?').next().unwrap_or("");
    let res = match (req.method(), path) {
        (Method::Options, _) => {
            let mut r = Response::from_data(Vec::new()).with_status_code(204);
            for h in cors(&origin) {
                r.add_header(h);
            }
            r
        }
        (Method::Get, "/ping") => json(200, &origin, ping_body()),
        (Method::Post, "/hwp/convert") => convert(&mut req, &url, &origin),
        _ => error(404, &origin, "없는 주소예요."),
    };
    let _ = req.respond(res);
}

static SEQ: AtomicU64 = AtomicU64::new(0);

fn work_dir() -> std::io::Result<PathBuf> {
    let t = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let d = std::env::temp_dir()
        .join("bakkum-helper")
        .join(format!("{}-{}-{}", std::process::id(), SEQ.fetch_add(1, Ordering::Relaxed), t));
    std::fs::create_dir_all(&d)?;
    Ok(d)
}

fn convert(req: &mut Request, url: &str, origin: &str) -> Response<std::io::Cursor<Vec<u8>>> {
    let from = query(url, "from").unwrap_or_default();
    let to = query(url, "to").unwrap_or_default();
    if !matches!(from.as_str(), "hwp" | "hwpx") {
        return error(400, origin, "hwp·hwpx 파일만 받아요.");
    }
    let Some(fmt) = hwp::format_name(&to) else {
        return error(400, origin, "hwp·hwpx·pdf 로만 바꿀 수 있어요.");
    };
    if !hwp::available() {
        return error(503, origin, "이 PC에서 한글 프로그램을 찾지 못했어요. 한글(한컴오피스)이 깔려 있어야 해요.");
    }
    let mut body = Vec::new();
    if let Err(e) = req.as_reader().take(MAX_BODY + 1).read_to_end(&mut body) {
        return error(400, origin, &format!("파일을 받다가 끊겼어요: {e}"));
    }
    if body.len() as u64 > MAX_BODY {
        return error(413, origin, "300MB 가 넘는 파일은 받지 않아요.");
    }
    let dir = match work_dir() {
        Ok(d) => d,
        Err(e) => return error(500, origin, &format!("임시 폴더를 만들지 못했어요: {e}")),
    };
    let input = dir.join(format!("in.{from}"));
    let output = dir.join(format!("out.{to}"));
    let result = std::fs::write(&input, &body)
        .map_err(|e| format!("임시 파일을 쓰지 못했어요: {e}"))
        .and_then(|_| hwp::convert(&input, &output, fmt))
        .and_then(|_| std::fs::read(&output).map_err(|e| format!("바꾼 파일을 읽지 못했어요: {e}")));
    let _ = std::fs::remove_dir_all(&dir);
    match result {
        Ok(bytes) => {
            let mut r = Response::from_data(bytes);
            r.add_header(header("Content-Type", "application/octet-stream"));
            for h in cors(origin) {
                r.add_header(h);
            }
            r
        }
        Err(msg) => error(500, origin, &msg),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origins() {
        assert!(origin_allowed("https://lovleap-prog.github.io"));
        assert!(origin_allowed("http://localhost:8813"));
        assert!(!origin_allowed("https://evil.example"));
        assert!(!origin_allowed("https://lovleap-prog.github.io.evil.example"));
        assert!(!origin_allowed(""));
    }

    #[test]
    fn queries() {
        assert_eq!(query("/hwp/convert?from=HWP&to=hwpx", "from").as_deref(), Some("hwp"));
        assert_eq!(query("/hwp/convert?from=hwp", "to"), None);
    }
}
