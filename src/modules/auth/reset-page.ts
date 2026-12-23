import { appConfig } from "../../config";

export function resetPage() {
	const nonce = crypto.randomUUID();
	return new Response(
		`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reset password</title>
<h1>Reset password</h1>
<form hidden method="post">
<label>New password <input type="password" autocomplete="new-password" required minlength="${appConfig.signupMinPasswordLength}" maxlength="128"></label>
<button>Change password</button>
</form>
<p role="status">Open a valid password reset link to continue.</p>
<script nonce="${nonce}">
const token = new URLSearchParams(location.search).get('token');
history.replaceState(null, '', location.pathname);
const form = document.querySelector('form');
const message = document.querySelector('p');
if (token) {
  form.hidden = false;
  message.textContent = '';
}
form.onsubmit = async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const response = await fetch(location.pathname, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({token, password: form.querySelector('input').value})
    });
    if (response.ok) {
      form.reset();
      form.hidden = true;
      message.textContent = 'Password updated. You can now sign in.';
    } else {
      message.textContent = 'Reset failed. Check your password or request a fresh link.';
    }
  } catch {
    message.textContent = 'Connection failed. Try again.';
  } finally {
    button.disabled = false;
  }
};
</script></html>`,
		{
			headers: {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store",
				"content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`,
			},
		},
	);
}
