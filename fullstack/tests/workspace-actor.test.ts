import assert from "node:assert/strict";
import test from "node:test";
import {
  assertWorkspaceActor,
  sessionChanged,
  workspaceActor,
} from "../src/lib/workspace-actor";

test("same operator can sign in again without dropping pending checkout", () => {
  const actor = "a:CASHIER";
  assert.equal(sessionChanged(actor, actor), false);
  assert.equal(sessionChanged(actor, null), false);
  assert.equal(sessionChanged(actor, "logout"), true);
  assert.equal(sessionChanged(actor, "a:OWNER"), true);
  assert.equal(sessionChanged(actor, "b:CASHIER"), true);
});

test("stale workspace rejects a different operator or changed role", () => {
  const user = { id: "cashier-a", role: "CASHIER" } as const;
  const rendered = workspaceActor(user);
  assertWorkspaceActor(rendered, user);
  assertWorkspaceActor(null, user);
  assert.throws(
    () => assertWorkspaceActor(rendered, { ...user, id: "cashier-b" }),
    { status: 401 },
  );
  assert.throws(
    () => assertWorkspaceActor(rendered, { ...user, role: "OWNER" }),
    { status: 401 },
  );
  assert.throws(() => assertWorkspaceActor("", user), { status: 401 });
});
