use super::{Message, MessageRole, Session};

pub fn render_html(session: &Session) -> String {
    let mode_str = format!("{:?}", session.mode);
    let provider = &session.provider;
    let created = format_timestamp(session.created_at);
    let messages_html: String = session
        .messages
        .iter()
        .map(|m| render_message(m))
        .collect();

    format!(
        r#"<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Pointer Session — {id}</title>
<style>
  @page {{ margin: 1in; }}
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  body {{ font-family: -apple-system, 'SF Pro Text', 'Helvetica Neue', sans-serif; font-size: 14px; line-height: 1.6; color: #1d1d1f; background: #fff; padding: 40px; }}
  h1 {{ font-size: 18px; font-weight: 600; margin-bottom: 4px; color: #1d1d1f; }}
  .meta {{ font-size: 12px; color: #6e6e73; margin-bottom: 24px; }}
  .msg {{ margin-bottom: 16px; padding: 12px 16px; border-radius: 8px; }}
  .msg--user {{ background: #0071e3; color: #fff; }}
  .msg--assistant {{ background: #f5f5f7; color: #1d1d1f; }}
  .msg--system {{ background: #f0f0f0; color: #6e6e73; font-style: italic; }}
  .msg__role {{ font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; opacity: 0.7; }}
  .msg__time {{ font-size: 10px; opacity: 0.5; float: right; }}
  .msg__content {{ white-space: pre-wrap; word-break: break-word; }}
  pre {{ white-space: pre-wrap; font-family: 'SF Mono', 'Menlo', monospace; font-size: 12px; background: rgba(0,0,0,0.04); padding: 8px; border-radius: 4px; margin: 8px 0; }}
  code {{ font-family: 'SF Mono', 'Menlo', monospace; font-size: 12px; }}
</style>
</head>
<body>
<h1>Pointer Session</h1>
<p class="meta">Session {id} &middot; {mode} &middot; {provider} &middot; {created}</p>
{messages}
</body>
</html>"#,
        id = session.id,
        mode = mode_str,
        provider = provider,
        created = created,
        messages = messages_html
    )
}

fn render_message(msg: &Message) -> String {
    let role_class = match msg.role {
        MessageRole::User => "msg--user",
        MessageRole::Assistant => "msg--assistant",
        MessageRole::System => "msg--system",
    };
    let role_label = format!("{:?}", msg.role);
    let ts = format_timestamp(msg.timestamp);
    let content = escape_html(&msg.content);

    format!(
        r#"<div class="msg {role_class}">
  <div class="msg__role">{role} <span class="msg__time">{time}</span></div>
  <div class="msg__content">{content}</div>
</div>
"#,
        role_class = role_class,
        role = role_label,
        time = ts,
        content = content
    )
}

fn format_timestamp(secs: u64) -> String {
    // Simple local time formatting without chrono dependency
    let secs_per_min = 60u64;
    let secs_per_hour = 3600;
    let secs_per_day = 86400;
    let days = secs / secs_per_day;
    let hours = (secs % secs_per_day) / secs_per_hour;
    let mins = (secs % secs_per_hour) / secs_per_min;
    let secs_remain = secs % secs_per_min;
    format!("{}+{:02}:{:02}:{:02}", days, hours, mins, secs_remain)
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}
