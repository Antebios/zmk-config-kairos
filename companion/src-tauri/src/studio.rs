use hidapi::{HidApi, HidDevice};
use serde::Deserialize;
use std::sync::Mutex;
use std::time::Duration;

// DIN chain: D1..4, D8..5, D9..12, D16..13, D17..19, D22..20.
// The left PCB is flipped, but the electrical order is unchanged.
const LEFT: [usize; 22] = [
    5, 17, 29, 42, 38, 28, 16, 4, 3, 15, 27, 37, 36, 26, 14, 2, 1, 13, 25, 24, 12, 0,
];
const RIGHT: [usize; 22] = [
    6, 18, 30, 43, 39, 31, 19, 7, 8, 20, 32, 40, 41, 33, 21, 9, 10, 22, 34, 35, 23, 11,
];
const BEGIN: u8 = 220;
const APPLY: u8 = 221;
const SAVE: u8 = 222;
static WRITER: Mutex<()> = Mutex::new(());

#[derive(Deserialize)]
pub enum Effect {
    Solid,
    Breathing,
    Pulse,
    Rainbow,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Light {
    hue: u16,
    saturation: u8,
    brightness: u8,
    speed: u8,
    enabled: bool,
    effect: Effect,
}

fn pack(light: &Option<Light>, base: bool) -> Result<u32, String> {
    let Some(light) = light else {
        return if base {
            Err("Base lighting is incomplete".into())
        } else {
            Ok(u32::MAX)
        };
    };
    if light.hue >= 360 || light.saturation > 100 || light.brightness > 100 || light.speed > 100 {
        return Err("RGB value outside supported range".into());
    }
    let effect = match light.effect {
        Effect::Solid => 0,
        Effect::Breathing => 1 << 23,
        Effect::Pulse => 1 << 31,
        Effect::Rainbow => (1 << 23) | (1 << 31),
    };
    let brightness = if light.enabled { light.brightness } else { 0 };
    Ok(u32::from_le_bytes([
        light.hue as u8,
        (light.hue >> 8) as u8 | light.saturation << 1,
        brightness,
        light.speed,
    ]) | effect)
}

fn encode(scenes: &[Vec<Option<Light>>]) -> Result<Vec<[u32; 2]>, String> {
    if scenes.len() != 10 || scenes.iter().any(|row| row.len() != 44) {
        return Err("Expected ten lighting scenes of 44 keys".into());
    }
    let mut words = Vec::with_capacity(BEGIN as usize);
    for (i, scene) in scenes.iter().enumerate() {
        for (left, right) in LEFT.iter().zip(RIGHT) {
            words.push([pack(&scene[*left], i == 0)?, pack(&scene[right], i == 0)?]);
        }
    }
    Ok(words)
}

pub(super) fn status(device: &HidDevice) -> Result<(u8, u32), String> {
    let mut buf = [0; 17];
    let n = device
        .get_feature_report(&mut buf)
        .map_err(|e| format!("RGB feature read: {e}"))?;
    // Some hidapi backends include an initial zero report ID for unnumbered reports.
    let report = match &buf[..n] {
        [0, rest @ ..] => rest,
        other => other,
    };
    if report.len() != 16 || !report.starts_with(b"KR\x01") {
        return Err("This keyboard does not support RGB Studio v1".into());
    }
    Ok((
        report[3],
        u32::from_le_bytes([report[4], report[5], report[6], report[7]]),
    ))
}

fn upload(scenes: Vec<Vec<Option<Light>>>, save: bool) -> Result<(), String> {
    let _lock = WRITER
        .try_lock()
        .map_err(|_| "Another RGB transfer is running")?;
    let words = encode(&scenes)?;
    let api = HidApi::new().map_err(|e| e.to_string())?;
    let mut devices = api
        .device_list()
        .filter(|info| crate::keyboard::matches(info));
    let info = devices.next().ok_or("Connect the left half by USB")?;
    if devices.next().is_some() {
        return Err("Connect only one Kairos44 before writing lighting".into());
    }
    let device = info.open_device(&api).map_err(|e| e.to_string())?;
    let (state, previous) = status(&device)?;
    if state == 2 {
        return Err("Keyboard is still applying a profile".into());
    }
    let token = previous.wrapping_add(1).max(1);
    for report in reports(&words, token, save) {
        device
            .send_feature_report(&report)
            .map_err(|e| format!("RGB command {}: {e}", report[4]))?;
    }
    for _ in 0..100 {
        std::thread::sleep(Duration::from_millis(100));
        match status(&device)? {
            (_, id) if id != token => return Err("RGB transfer interrupted".into()),
            (2, _) => continue,
            (3, _) => return Ok(()),
            (4, _) => {
                return Err(
                    "Right half did not confirm. Check split link and retry both halves.".into(),
                )
            }
            (5, _) => return Err("Device storage failed. Halves may differ; retry Save.".into()),
            _ => return Err("Keyboard rejected the profile".into()),
        }
    }
    Err("RGB confirmation timed out. Check both halves.".into())
}

fn reports(words: &[[u32; 2]], token: u32, save: bool) -> Vec<[u8; 17]> {
    let mut frames = Vec::with_capacity(words.len() + 2);
    let mut send = |op: u8, [left, right]: [u32; 2]| {
        let mut report = [0; 17];
        report[1..4].copy_from_slice(b"KR\x01");
        report[4] = op;
        report[5..9].copy_from_slice(&token.to_le_bytes());
        report[9..13].copy_from_slice(&left.to_le_bytes());
        report[13..17].copy_from_slice(&right.to_le_bytes());
        frames.push(report);
    };
    send(BEGIN, [0; 2]);
    let mut sums = [2166136261u32; 2];
    for (i, &pair) in words.iter().enumerate() {
        send(i as u8, pair);
        for side in 0..2 {
            sums[side] = (sums[side] ^ pair[side]).wrapping_mul(16777619);
        }
    }
    send(if save { SAVE } else { APPLY }, sums);
    frames
}

#[tauri::command]
pub async fn write_rgb(scenes: Vec<Vec<Option<Light>>>, save: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || upload(scenes, save))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_the_firmware_red_left_green_right_transaction() {
        let words = [[0x6464c800, 0x6464c878]; 220];
        let frames = reports(&words, 17, false);
        assert_eq!(frames.len(), 222);
        assert_eq!(&frames[0][..9], &[0, b'K', b'R', 1, 220, 17, 0, 0, 0]);
        assert_eq!(
            &frames[220][4..],
            &[219, 17, 0, 0, 0, 0, 200, 100, 100, 120, 200, 100, 100]
        );
        assert_eq!(
            &frames[221][4..],
            &[221, 17, 0, 0, 0, 0xf5, 0x30, 0x25, 0x3e, 0xb5, 0x8e, 0xa3, 0x45]
        );
        assert_eq!(reports(&words, 17, true)[221][4], 222);
    }

    #[test]
    fn maps_every_position_once_and_encodes_inheritance() {
        let mut keys = [LEFT, RIGHT].concat();
        keys.sort();
        assert_eq!(keys, (0..44).collect::<Vec<_>>());
        let mut scenes: Vec<Vec<_>> = (0..10).map(|_| (0..44).map(|_| None).collect()).collect();
        assert!(encode(&scenes).is_err());
        for i in 0..44 {
            scenes[0][i] = Some(Light {
                hue: 300,
                saturation: 100,
                brightness: i as u8,
                speed: 50,
                enabled: true,
                effect: Effect::Rainbow,
            });
        }
        let words = encode(&scenes).unwrap();
        assert_eq!(words[3], [0xb2aac92c, 0xb2abc92c]);
        assert_eq!(words[22], [u32::MAX; 2]);
        scenes[0][0].as_mut().unwrap().speed = 101;
        assert!(encode(&scenes).is_err());
    }
}
