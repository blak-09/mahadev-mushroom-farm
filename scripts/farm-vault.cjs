const { execFileSync } = require("node:child_process");
const path = require("node:path");

// Only encrypted text goes to disk. No secret is placed on a command line.
module.exports = function protect(value, decrypt = false) {
  const exe = path.join(
    process.env.SystemRoot,
    "System32/WindowsPowerShell/v1.0/powershell.exe",
  );
  const operation = decrypt ? "Unprotect" : "Protect";
  const script =
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; " +
    "$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd()); " +
    "$out=[Security.Cryptography.ProtectedData]::" +
    operation +
    "($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); " +
    "[Console]::Write([Convert]::ToBase64String($out))";
  const result = execFileSync(
    exe,
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      input: decrypt ? value : Buffer.from(value).toString("base64"),
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
      encoding: "utf8",
      timeout: 15000,
    },
  );
  if (!result) throw Error();
  return decrypt ? Buffer.from(result, "base64").toString() : result;
};
