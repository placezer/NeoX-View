// NeoX View hub client against the real NetHub hub + memory server + Modbus simulator.
#[path = "../../../src-tauri/src/hub.rs"]
mod hub;

use nethub_config::{Project, ServerConfig};
use nethub_core::Hub;
use nethub_sim::{serve_tcp, Slave};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::net::TcpListener;

#[tokio::main]
async fn main() {
    let slave = Slave::new(1);
    slave.set_holding(0, &[1000, 2000, 3000]);
    let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let sim_port = l.local_addr().unwrap().port();
    tokio::spawn(serve_tcp(l, slave.clone()));
    let project = Project::from_toml(&format!(r#"
[project]
name = "view check"
[[port]]
id = 0
name = "sim"
protocol = "modbus-tcp"
period_ms = 50
timeout_ms = 300
device = {{ kind = "tcp", host = "127.0.0.1", port = {sim_port} }}
memory = {{ word = 100 }}
[[port.read]]
address = "40001"
count = 10
buf = 0
"#)).unwrap();
    let hubx = Arc::new(tokio::sync::Mutex::new(Some(Hub::start(project).unwrap())));
    let cfg = ServerConfig { enabled: true, bind: "127.0.0.1".into(), port: 0, allow_write: true, allow: vec![] };
    let server = nethub_server::start(&cfg, hubx.clone()).await.unwrap();
    let port = server.addr().port();

    let log: Arc<Mutex<Vec<(String, Value)>>> = Arc::new(Mutex::new(vec![]));
    let l2 = log.clone();
    let emit: hub::Emit = Arc::new(move |n: &str, v: Value| l2.lock().unwrap().push((n.into(), v)));
    let (h, task) = hub::start(emit, hub::Target { host: "127.0.0.1".into(), port, period_ms: 50 },
        vec![hub::Range { port: 0, mem: "word".into(), start: 0, count: 12 }]);
    tokio::spawn(task);

    let wait = |f: Box<dyn Fn(&(String, Value)) -> bool>| {
        let log = log.clone();
        async move {
            for _ in 0..200 {
                if let Some(x) = log.lock().unwrap().iter().rev().find(|x| f(x)) { return x.1.clone(); }
                tokio::time::sleep(Duration::from_millis(25)).await;
            }
            panic!("not seen: {:#?}", log.lock().unwrap().iter().rev().take(5).collect::<Vec<_>>());
        }
    };
    let hello = wait(Box::new(|(n, v)| n == "hub" && v["state"] == "online")).await;
    println!("1. 연결: server={} project={} allow_write={}", hello["info"]["server"], hello["info"]["project"], hello["info"]["allow_write"]);
    let m = wait(Box::new(|(n, v)| n == "mem" && v["values"][0] == 1000.0 && v["quality"][0] == "good")).await;
    println!("2. 첫 값: values[0..3]={} {} {}, quality[0]={}, quality[11]={}", m["values"][0], m["values"][1], m["values"][2], m["quality"][0], m["quality"][11]);
    slave.set_holding(1, &[2222]);
    let m = wait(Box::new(|(n, v)| n == "mem" && v["values"][1] == 2222.0)).await;
    println!("3. 장치 값 바뀜 → 알림: values[1]={}", m["values"][1]);
    let r = h.request_owned(json!({"op": "write_device", "port": 0, "address": "40003", "kind": "word", "value": 777})).await;
    println!("4. write_device 응답: {:?}", r.map(|v| v["ok"].clone()));
    let m = wait(Box::new(|(n, v)| n == "mem" && v["values"][2] == 777.0)).await;
    println!("5. 쓴 값이 다시 읽혀 옴: values[2]={}", m["values"][2]);
    let bad = h.request_owned(json!({"op": "write_device", "port": 0, "address": "zzz", "kind": "word", "value": 1})).await;
    println!("6. 틀린 주소 쓰기: {:?}", bad.err());
    h.stop();
    wait(Box::new(|(n, v)| n == "hub" && v["state"] == "stopped")).await;
    println!("7. 끊기 정상. 모두 통과");
    std::process::exit(0);
}
