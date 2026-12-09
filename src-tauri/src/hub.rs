//! Client of the NeoX NetHub memory server (TCP, one JSON object per line).
//! See NetHub `docs/nethub-memory-protocol.md` (protocol v1).
//!
//! One background task keeps the connection: hello → subscribe every range the
//! screens need → forwards each notification to the window as a `mem` event.
//! When the link drops it retries every 2 s until `stop` is called.
//! Values are never zeroed here: the window keeps the last value and shows the quality.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Duration;
use std::future::Future;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;
use tokio::sync::{mpsc, oneshot, watch};

/// One window of a port memory the screens need.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
pub struct Range {
    pub port: u16,
    pub mem: String,
    pub start: u32,
    pub count: u32,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Target {
    pub host: String,
    pub port: u16,
    pub period_ms: u32,
}

type Reply = oneshot::Sender<Result<Value, String>>;

pub struct Handle {
    stop: watch::Sender<bool>,
    req: mpsc::Sender<(Value, Reply)>,
}

impl Handle {
    pub fn stop(&self) {
        let _ = self.stop.send(true);
    }

    /// Sends one request (`op` and its fields, without `id`) and waits for the answer.
    /// The returned future does not borrow the handle, so no lock is held while waiting.
    pub fn request_owned(
        &self,
        body: Value,
    ) -> impl std::future::Future<Output = Result<Value, String>> + Send + 'static {
        let req = self.req.clone();
        async move {
            let (tx, rx) = oneshot::channel();
            req.send((body, tx))
                .await
                .map_err(|_| "NetHub 연결이 닫혀 있음".to_string())?;
            match tokio::time::timeout(Duration::from_secs(30), rx).await {
                Ok(Ok(r)) => r,
                Ok(Err(_)) => Err("연결이 끊겨 응답을 받지 못함".into()),
                Err(_) => Err("NetHub 응답 시간 초과 (30초)".into()),
            }
        }
    }
}

/// Sends an event to the window (`hub`, `mem`, `hub_warn`). Tests pass a closure that records them.
pub type Emit = Arc<dyn Fn(&str, Value) + Send + Sync>;

fn status(app: &Emit, state: &str, message: &str, info: Value) {
    app(
        "hub",
        json!({ "state": state, "message": message, "info": info }),
    );
}

/// Makes the connection task. The caller spawns the returned future on its runtime.
pub fn start(
    app: Emit,
    target: Target,
    ranges: Vec<Range>,
) -> (Handle, impl Future<Output = ()> + Send + 'static) {
    let (stop_tx, stop_rx) = watch::channel(false);
    let (req_tx, req_rx) = mpsc::channel(256);
    (
        Handle {
            stop: stop_tx,
            req: req_tx,
        },
        run(app, target, ranges, stop_rx, req_rx),
    )
}

async fn run(
    app: Emit,
    target: Target,
    ranges: Vec<Range>,
    mut stop: watch::Receiver<bool>,
    mut req_rx: mpsc::Receiver<(Value, Reply)>,
) {
    let addr = format!("{}:{}", target.host, target.port);
    loop {
        if *stop.borrow() {
            break;
        }
        status(&app, "connecting", &format!("{addr}에 연결 중"), Value::Null);
        let msg = match tokio::time::timeout(Duration::from_secs(3), TcpStream::connect(&addr)).await
        {
            Ok(Ok(s)) => {
                let _ = s.set_nodelay(true);
                match session(&app, s, &target, &ranges, &mut stop, &mut req_rx).await {
                    Ok(()) => break, // stopped
                    Err(e) => e,
                }
            }
            Ok(Err(e)) => format!("{addr}에 연결하지 못함: {e}"),
            Err(_) => format!("{addr} 연결 시간 초과"),
        };
        status(&app, "offline", &msg, Value::Null);
        // Wait 2 s before retrying; answer requests with an error meanwhile.
        let wait = tokio::time::sleep(Duration::from_secs(2));
        tokio::pin!(wait);
        loop {
            tokio::select! {
                _ = &mut wait => break,
                _ = stop.changed() => break,
                r = req_rx.recv() => match r {
                    Some((_, tx)) => { let _ = tx.send(Err(format!("NetHub에 연결되지 않음 ({msg})"))); }
                    None => return,
                },
            }
        }
    }
    status(&app, "stopped", "연결 끊음", Value::Null);
}

async fn send(w: &mut tokio::net::tcp::OwnedWriteHalf, v: &Value) -> Result<(), String> {
    let mut line = v.to_string();
    line.push('\n');
    w.write_all(line.as_bytes())
        .await
        .map_err(|e| format!("보내기 실패: {e}"))
}

/// Ids at or above this are internal (hello, subscribe).
const INTERNAL: u64 = 1 << 40;

async fn session(
    app: &Emit,
    s: TcpStream,
    target: &Target,
    ranges: &[Range],
    stop: &mut watch::Receiver<bool>,
    req_rx: &mut mpsc::Receiver<(Value, Reply)>,
) -> Result<(), String> {
    let (r, mut w) = s.into_split();
    let mut lines = BufReader::new(r).lines();
    let mut pending: HashMap<u64, Reply> = HashMap::new();
    let mut next_id: u64 = 1;

    send(&mut w, &json!({"id": INTERNAL, "op": "hello", "name": "NeoX View"})).await?;
    let period = target.period_ms.max(50);
    for (i, r) in ranges.iter().enumerate() {
        let req = json!({
            "id": INTERNAL + 1 + i as u64, "op": "subscribe",
            "port": r.port, "mem": r.mem, "start": r.start, "count": r.count, "period_ms": period,
        });
        send(&mut w, &req).await?;
    }

    loop {
        tokio::select! {
            _ = stop.changed() => {
                if *stop.borrow() { return Ok(()); }
            }
            r = req_rx.recv() => {
                let Some((mut body, tx)) = r else { return Ok(()) };
                let id = next_id;
                next_id += 1;
                body["id"] = json!(id);
                if let Err(e) = send(&mut w, &body).await {
                    let _ = tx.send(Err(e.clone()));
                    return Err(e);
                }
                pending.insert(id, tx);
            }
            line = lines.next_line() => {
                let line = match line {
                    Ok(Some(l)) => l,
                    Ok(None) => return Err("NetHub가 연결을 닫음".into()),
                    Err(e) => return Err(format!("받기 실패: {e}")),
                };
                let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
                if v.get("sub").is_some() && v.get("id").is_none() {
                    app("mem", v);
                    continue;
                }
                let Some(id) = v.get("id").and_then(Value::as_u64) else {
                    // A line without id: the server is closing with a reason.
                    if let Some(e) = v.get("error").and_then(Value::as_str) { return Err(e.to_string()); }
                    continue;
                };
                let ok = v.get("ok").and_then(Value::as_bool).unwrap_or(false);
                let err = v.get("error").and_then(Value::as_str).unwrap_or("알 수 없는 오류").to_string();
                if id == INTERNAL {
                    if !ok { return Err(err); }
                    status(app, "online", "연결됨", v.clone());
                } else if id > INTERNAL {
                    let i = (id - INTERNAL - 1) as usize;
                    if ok {
                        app("mem", v);
                    } else {
                        let r = ranges.get(i).cloned();
                        app("hub_warn", json!({ "range": r, "error": err }));
                    }
                } else if let Some(tx) = pending.remove(&id) {
                    let _ = tx.send(if ok { Ok(v) } else { Err(err) });
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;
    use tokio::net::TcpListener;

    type Log = Arc<Mutex<Vec<(String, Value)>>>;

    fn recorder() -> (Emit, Log) {
        let log: Log = Arc::new(Mutex::new(Vec::new()));
        let l = log.clone();
        (
            Arc::new(move |n: &str, v: Value| l.lock().unwrap().push((n.to_string(), v))),
            log,
        )
    }

    async fn wait_for(log: &Log, f: impl Fn(&(String, Value)) -> bool) -> Value {
        for _ in 0..200 {
            if let Some(x) = log.lock().unwrap().iter().find(|x| f(x)) {
                return x.1.clone();
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        panic!("event not seen: {:?}", log.lock().unwrap());
    }

    /// A fake memory server: answers hello/subscribe/write_device like NetHub v1,
    /// pushes one change, then (on `drop_after_push`) closes the link once.
    async fn fake_server(l: TcpListener, drops: usize) {
        let mut served = 0;
        loop {
            let (s, _) = l.accept().await.unwrap();
            let (r, mut w) = s.into_split();
            let mut lines = BufReader::new(r).lines();
            served += 1;
            while let Ok(Some(line)) = lines.next_line().await {
                let q: Value = serde_json::from_str(&line).unwrap();
                let id = q["id"].clone();
                let ans = match q["op"].as_str().unwrap() {
                    "hello" => json!({"id": id, "ok": true, "server": "neox-nethub", "version": 1, "project": "fake", "allow_write": true}),
                    "subscribe" => json!({"id": id, "ok": true, "sub": 1, "port": q["port"], "mem": q["mem"], "start": q["start"], "size": 100,
                                         "values": [1.0, 2.0], "quality": ["good", null]}),
                    "write_device" if q["value"] == 99 => json!({"id": id, "ok": false, "error": "장치가 거부함"}),
                    "write_device" => json!({"id": id, "ok": true}),
                    _ => json!({"id": id, "ok": false, "error": "모르는 요청"}),
                };
                w.write_all(format!("{ans}\n").as_bytes()).await.unwrap();
                if q["op"] == "subscribe" {
                    let push = json!({"sub": 1, "port": 0, "mem": "word", "start": 0, "size": 100, "values": [5.0, 6.0], "quality": ["good", "good"]});
                    w.write_all(format!("{push}\n").as_bytes()).await.unwrap();
                    if served <= drops {
                        tokio::time::sleep(Duration::from_millis(50)).await;
                        break; // drop the connection
                    }
                }
            }
        }
    }

    fn target(port: u16) -> Target {
        Target { host: "127.0.0.1".into(), port, period_ms: 100 }
    }
    fn ranges() -> Vec<Range> {
        vec![Range { port: 0, mem: "word".into(), start: 0, count: 2 }]
    }

    #[tokio::test]
    async fn subscribe_push_and_requests() {
        let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = l.local_addr().unwrap().port();
        tokio::spawn(fake_server(l, 0));
        let (emit, log) = recorder();
        let (h, task) = start(emit, target(port), ranges());
        tokio::spawn(task);

        let hello = wait_for(&log, |(n, v)| n == "hub" && v["state"] == "online").await;
        assert_eq!(hello["info"]["project"], "fake");
        let first = wait_for(&log, |(n, v)| n == "mem" && v["values"][0] == 1.0).await;
        assert_eq!(first["quality"][1], Value::Null);
        wait_for(&log, |(n, v)| n == "mem" && v["values"][0] == 5.0).await;

        let ok = h.request_owned(json!({"op": "write_device", "port": 0, "address": "40001", "kind": "word", "value": 5})).await;
        assert!(ok.is_ok(), "{ok:?}");
        let err = h.request_owned(json!({"op": "write_device", "port": 0, "address": "40001", "kind": "word", "value": 99})).await;
        assert_eq!(err.unwrap_err(), "장치가 거부함");

        h.stop();
        wait_for(&log, |(n, v)| n == "hub" && v["state"] == "stopped").await;
    }

    #[tokio::test]
    async fn reconnects_after_drop() {
        let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = l.local_addr().unwrap().port();
        tokio::spawn(fake_server(l, 1));
        let (emit, log) = recorder();
        let (h, task) = start(emit, target(port), ranges());
        tokio::spawn(task);
        wait_for(&log, |(n, v)| n == "hub" && v["state"] == "offline").await;
        // After the 2 s wait it connects again and subscribes again.
        tokio::time::sleep(Duration::from_millis(2300)).await;
        let online = log.lock().unwrap().iter().filter(|(n, v)| n == "hub" && v["state"] == "online").count();
        assert_eq!(online, 2);
        h.stop();
    }

    #[tokio::test]
    async fn no_server_means_offline_and_requests_fail() {
        // Bind then drop to get a port nobody listens on.
        let port = TcpListener::bind("127.0.0.1:0").await.unwrap().local_addr().unwrap().port();
        let (emit, log) = recorder();
        let (h, task) = start(emit, target(port), ranges());
        tokio::spawn(task);
        let off = wait_for(&log, |(n, v)| n == "hub" && v["state"] == "offline").await;
        assert!(off["message"].as_str().unwrap().contains("연결하지 못함"));
        let r = h.request_owned(json!({"op": "ports"})).await;
        assert!(r.unwrap_err().contains("연결되지 않음"));
        h.stop();
    }
}
