# M2-12 — Read-only assistant boundary

AC-01: Disabled unless explicitly enabled with a nonblank operator credential. Admin realm and ai.chat permission required. Only one own message property, 1–8000 characters; no context, attachment, action, tool or endpoint input.
AC-02: Fixed HTTPS host and path, all resolved IPv4 addresses must be public. Pin the selected address, use explicit TLS hostname verification, no pooled connection, redirects or fallback. A single 25-second wall-clock budget covers DNS and response; late DNS results must not open a socket.
AC-03: Only a single nonempty bounded text completion is accepted. Reject malformed JSON, tool/function calls, non-200 responses, truncated/oversized bodies and credential reflection. Provider errors remain generic; never return upstream diagnostics. Retain the existing reply/actionResult/requiresConfirmation contract.
AC-04: Keep the active module on SafeAiService, preserve opt-in UI and external-provider privacy notice. Legacy service/widget are not removed without full source/public API reachability evidence; block legacy assistant endpoints at the BFF. No migration or package publication.
AC-05: Regression coverage for denial, DNS deadline, fixed TLS identity, response bounds, aborts and error sanitization; document remaining provider, deployment and legacy acceptance gaps.
