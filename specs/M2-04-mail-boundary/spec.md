# M2-04 — Mail template and SMTP boundaries

AC-01: Keep renderTemplate as raw text substitution with own-property traversal; block prototype keys and inherited data, never imply arbitrary HTML sanitization. Both drivers escape all built-in HTML placeholders, including subject and appName; link placeholders require absolute HTTPS or loopback HTTP, no embedded credentials/control characters. Missing/invalid required links fail before send. Unknown templates preserve caller-supplied trusted HTML; prototype names cannot select a template.
AC-02: SMTP forwards string/object recipients, reply-to and supported attachments without lossy joining. Reject header control characters, untyped attachment paths/URLs; set Nodemailer disableFileAccess/disableUrlAccess. Do not claim that arbitrary recipient addresses are authorized.
AC-03: Concurrent sends initialize one lazy transport; failed initialization may be retried. Delivery failures propagate without implicit resend.
AC-04: Tests use mocked Nodemailer and disposable data only. Bump mail to 0.2.0-rc.2; CLI remains unpublished RC2. Historical RC1 audit remains fixed.
AC-05: Document compatibility: raw custom HTML remains trusted caller input; built-in links must use valid configured application URL, host allowlisting belongs to caller. No production SMTP, no credential or delivery logs, no claim of mail delivery/TLS acceptance.

Non-goals: SMTP credential management, transport security policy, production mock policy and mail-service logging/queue retention are separate. Preserve existing offline mock behavior to avoid breaking default scaffold and auth flow.
