use tauri::{AppHandle, Manager, Monitor, WebviewUrl, WebviewWindowBuilder};

use crate::db::models::{AppSettings, WindowBounds};
use crate::error::AppError;

pub const MAIN_WINDOW_LABEL: &str = "main";
pub const MINI_READER_LABEL: &str = "mini-reader";
pub const CHARACTER_FLOAT_LABEL: &str = "character-float";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MonitorRect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

impl MonitorRect {
    fn from_monitor(monitor: &Monitor) -> Self {
        let scale = monitor.scale_factor().max(1.0);
        let pos = monitor.position();
        let size = monitor.size();
        Self {
            x: (pos.x as f64 / scale).round() as i32,
            y: (pos.y as f64 / scale).round() as i32,
            width: ((size.width as f64 / scale).round() as u32).max(1),
            height: ((size.height as f64 / scale).round() as u32).max(1),
        }
    }

    fn contains_point(&self, px: i32, py: i32) -> bool {
        let px = px as i64;
        let py = py as i64;
        let x0 = self.x as i64;
        let y0 = self.y as i64;
        let x1 = x0 + self.width as i64;
        let y1 = y0 + self.height as i64;
        px >= x0 && px < x1 && py >= y0 && py < y1
    }
}

pub fn clamp_bounds_to_monitor(
    bounds: &WindowBounds,
    monitor: &MonitorRect,
    min_w: u32,
    min_h: u32,
) -> WindowBounds {
    let width = bounds.width.max(min_w).min(monitor.width);
    let height = bounds.height.max(min_h).min(monitor.height);

    let min_x = monitor.x as i64;
    let max_x = min_x + monitor.width.saturating_sub(width) as i64;
    let x = (bounds.x as i64).clamp(min_x, max_x) as i32;

    let min_y = monitor.y as i64;
    let max_y = min_y + monitor.height.saturating_sub(height) as i64;
    let y = (bounds.y as i64).clamp(min_y, max_y) as i32;

    WindowBounds {
        x,
        y,
        width,
        height,
    }
}

fn select_target_monitor(app: &AppHandle, bounds: &WindowBounds) -> Option<MonitorRect> {
    let monitors: Vec<MonitorRect> = app
        .available_monitors()
        .ok()
        .unwrap_or_default()
        .iter()
        .map(MonitorRect::from_monitor)
        .collect();

    let cx = (bounds.x as i64 + (bounds.width as i64) / 2) as i32;
    let cy = (bounds.y as i64 + (bounds.height as i64) / 2) as i32;

    if let Some(m) = monitors.iter().find(|m| m.contains_point(cx, cy)) {
        return Some(*m);
    }

    if let Ok(Some(primary)) = app.primary_monitor() {
        return Some(MonitorRect::from_monitor(&primary));
    }

    monitors.into_iter().next()
}

fn open_or_focus_floating(
    app: &AppHandle,
    label: &str,
    url: &str,
    title: &str,
    always_on_top: bool,
    min_w: u32,
    min_h: u32,
    default_w: u32,
    default_h: u32,
    saved_bounds: Option<&WindowBounds>,
) -> Result<(), AppError> {
    if let Some(window) = app.get_webview_window(label) {
        let _ = window.unminimize();
        window.show().map_err(|e| AppError::Other(e.to_string()))?;
        window
            .set_focus()
            .map_err(|e| AppError::Other(e.to_string()))?;
        return Ok(());
    }

    let mut builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App(url.into()))
        .title(title)
        .decorations(false)
        .transparent(true)
        .always_on_top(always_on_top)
        .resizable(true)
        .min_inner_size(min_w as f64, min_h as f64);

    if let Some(bounds) = saved_bounds {
        let clamped = if let Some(monitor) = select_target_monitor(app, bounds) {
            clamp_bounds_to_monitor(bounds, &monitor, min_w, min_h)
        } else {
            WindowBounds {
                x: bounds.x,
                y: bounds.y,
                width: bounds.width.max(min_w),
                height: bounds.height.max(min_h),
            }
        };
        builder = builder
            .inner_size(clamped.width as f64, clamped.height as f64)
            .position(clamped.x as f64, clamped.y as f64);
    } else {
        builder = builder
            .inner_size(default_w as f64, default_h as f64)
            .center();
    }

    builder
        .build()
        .map_err(|e| AppError::Other(e.to_string()))?;

    Ok(())
}

pub fn open_or_focus_mini_reader(app: &AppHandle, settings: &AppSettings) -> Result<(), AppError> {
    let default_w = settings.max_width.clamp(560, 960);
    let default_h = 740;
    // Upgrade legacy tiny v1 mini-reader bounds (460x320) to match main reading page size
    let effective_bounds = settings.mini_bounds.as_ref().filter(|b| {
        !(b.width <= 480 && b.height <= 360)
    });

    open_or_focus_floating(
        app,
        MINI_READER_LABEL,
        "index.html",
        "迷你閱讀窗",
        settings.mini_always_on_top,
        420,
        480,
        default_w,
        default_h,
        effective_bounds,
    )
}

pub fn open_or_focus_character_float(
    app: &AppHandle,
    settings: &AppSettings,
) -> Result<(), AppError> {
    open_or_focus_floating(
        app,
        CHARACTER_FLOAT_LABEL,
        "index.html",
        "人物對照",
        settings.char_float_always_on_top,
        280,
        320,
        380,
        560,
        settings.char_float_bounds.as_ref(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const MONITOR_1080P: MonitorRect = MonitorRect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    };

    #[test]
    fn clamp_keeps_valid_in_bounds_coordinates_unchanged() {
        let bounds = WindowBounds {
            x: 120,
            y: 80,
            width: 460,
            height: 320,
        };
        let clamped = clamp_bounds_to_monitor(&bounds, &MONITOR_1080P, 280, 180);
        assert_eq!(clamped, bounds);
    }

    #[test]
    fn clamp_pulls_offscreen_coordinates_back_inside_monitor() {
        // Offscreen negative (e.g., unplugged left monitor)
        let left_offscreen = WindowBounds {
            x: -1600,
            y: -400,
            width: 460,
            height: 320,
        };
        let clamped_left = clamp_bounds_to_monitor(&left_offscreen, &MONITOR_1080P, 280, 180);
        assert_eq!(
            clamped_left,
            WindowBounds {
                x: 0,
                y: 0,
                width: 460,
                height: 320,
            }
        );

        // Offscreen right/bottom (e.g., unplugged right monitor)
        let right_offscreen = WindowBounds {
            x: 2400,
            y: 1200,
            width: 460,
            height: 320,
        };
        let clamped_right = clamp_bounds_to_monitor(&right_offscreen, &MONITOR_1080P, 280, 180);
        assert_eq!(
            clamped_right,
            WindowBounds {
                x: 1920 - 460,
                y: 1080 - 320,
                width: 460,
                height: 320,
            }
        );
    }

    #[test]
    fn clamp_enforces_min_and_caps_oversized_dimensions() {
        let too_small = WindowBounds {
            x: 50,
            y: 60,
            width: 100,
            height: 80,
        };
        let clamped_small = clamp_bounds_to_monitor(&too_small, &MONITOR_1080P, 280, 180);
        assert_eq!(
            clamped_small,
            WindowBounds {
                x: 50,
                y: 60,
                width: 280,
                height: 180,
            }
        );

        let too_large = WindowBounds {
            x: 100,
            y: 100,
            width: 3000,
            height: 2000,
        };
        let clamped_large = clamp_bounds_to_monitor(&too_large, &MONITOR_1080P, 280, 180);
        assert_eq!(
            clamped_large,
            WindowBounds {
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
            }
        );
    }
}
