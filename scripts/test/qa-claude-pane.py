import json
import os
from pathlib import Path

import pexpect

profile = Path(os.environ["CLAUDE_CONFIG_DIR"])
project = Path(os.environ["RUNNER_TEMP"]) / "syw-pane-chat"
project.mkdir(exist_ok=True)
settings = profile / ".claude.json"
state = json.loads(settings.read_text()) if settings.exists() else {}
state.update(hasCompletedOnboarding=True, theme="light")
state.setdefault("projects", {})[str(project)] = {"hasTrustDialogAccepted": True}
settings.write_text(json.dumps(state))
env = dict(os.environ, TERM="xterm-256color", LANG="en_US.UTF-8", LC_ALL="en_US.UTF-8",
           ANTHROPIC_BASE_URL="http://127.0.0.1:1", ANTHROPIC_AUTH_TOKEN="local-pane-test",
           DISABLE_AUTOUPDATER="1", DISABLE_TELEMETRY="1", DISABLE_ERROR_REPORTING="1")
child = pexpect.spawn("claude", ["--model", "sonnet", "--permission-mode", "plan"],
                      cwd=str(project), env=env, dimensions=(40,120), encoding="utf-8", timeout=50)
try:
    child.expect(["bypass permissions", "for shortcuts", "Welcome", "Claude Code"])
    import time
    time.sleep(4)
    child.send("/sources")
    time.sleep(1)
    child.send("\r")
    index = child.expect(["No sources yet", "Unknown (slash )?command", pexpect.TIMEOUT, pexpect.EOF])
    if index != 0:
        import re
        print(re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", child.before)[-900:])
        raise SystemExit("Terminal did not render the Sources pane")
    print("Installed /sources rendered the empty Sources pane in Claude Code")
finally:
    child.close(force=True)
