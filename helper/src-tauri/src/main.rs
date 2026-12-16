//! 바꿈 PC 도우미
//!
//! 학교 앱(웹)은 보안 때문에 PC에 깔린 프로그램을 움직일 수 없다. 이 도우미가 PC 안에서 조용히
//! 기다리다가, 학교 앱이 넘긴 파일을 한글로 바꿔 돌려준다. 화면 오른쪽 아래(알림 영역)에 산다.
//! 창을 닫아도 꺼지지 않고, [끝내기] 를 눌러야 꺼진다.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod hwp;
mod server;

use serde::Serialize;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_opener::OpenerExt;

const APP_URL: &str = "https://lovleap-prog.github.io/nakseong-lab/#/tools";
const HIDDEN_ARG: &str = "--hidden";

#[derive(Serialize)]
struct Status {
    version: &'static str,
    port: u16,
    server: Result<(), String>,
    hwp: bool,
    autostart: bool,
    app_url: &'static str,
}

#[tauri::command]
fn status(app: AppHandle) -> Status {
    Status {
        version: env!("CARGO_PKG_VERSION"),
        port: server::PORT,
        server: server::state(),
        hwp: hwp::available(),
        autostart: app.autolaunch().is_enabled().unwrap_or(false),
        app_url: APP_URL,
    }
}

#[tauri::command]
fn set_autostart(app: AppHandle, on: bool) -> Result<bool, String> {
    let al = app.autolaunch();
    let r = if on { al.enable() } else { al.disable() };
    r.map_err(|e| format!("바꾸지 못했어요: {e}"))?;
    Ok(al.is_enabled().unwrap_or(on))
}

#[tauri::command]
fn open_app(app: AppHandle) -> Result<(), String> {
    app.opener()
        .open_url(APP_URL, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn hide(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn main() {
    let app = tauri::Builder::default()
        // 두 번째로 실행하면 새로 켜지 말고 이미 켜진 도우미 창을 보여 준다.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show(app)))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![HIDDEN_ARG]),
        ))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![status, set_autostart, open_app, hide, quit])
        .setup(|app| {
            server::start();

            // 처음 깔고 켠 날에는 Windows 를 켤 때 같이 켜지게 해 둔다(창에서 끌 수 있다).
            let first = app
                .path()
                .app_config_dir()
                .map(|d| d.join("first-run-done"))
                .ok();
            if let Some(mark) = first {
                if !mark.exists() {
                    let _ = app.autolaunch().enable();
                    if let Some(p) = mark.parent() {
                        let _ = std::fs::create_dir_all(p);
                    }
                    let _ = std::fs::write(&mark, b"1");
                }
            }

            let head = MenuItem::with_id(app, "head", "바꿈 PC 도우미 · 켜져 있어요", false, None::<&str>)?;
            let open = MenuItem::with_id(app, "show", "도우미 창 보기", true, None::<&str>)?;
            let web = MenuItem::with_id(app, "web", "학교 앱 파일 도구 열기", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "끝내기", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&head, &sep, &open, &web, &quit])?;

            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("바꿈 PC 도우미")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "show" => show(app),
                    "web" => {
                        let _ = app.opener().open_url(APP_URL, None::<&str>);
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = e
                    {
                        show(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            // Windows 를 켤 때 같이 켜진 것이면 창 없이 알림 영역에서만 기다린다.
            if !std::env::args().any(|a| a == HIDDEN_ARG) {
                show(app.handle());
            }
            Ok(())
        })
        .on_window_event(|w, e| {
            // 창의 X 는 숨기기만 한다. 도우미는 계속 일한다.
            if let WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("도우미를 시작하지 못했어요");

    app.run(|_app, e| {
        // 창이 모두 숨어도 끝내지 않는다([끝내기] 로 부른 exit(0) 만 끝낸다).
        if let RunEvent::ExitRequested { api, code, .. } = e {
            if code.is_none() {
                api.prevent_exit();
            }
        }
    });
}
