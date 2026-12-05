const test = require("node:test");
const assert = require("node:assert/strict");

const { signToken, verifyToken, requireAuth } = require("../middleware/auth");
const { createRateLimiter } = require("../middleware/rateLimit");

test("JWT signToken and verifyToken roundtrip", () => {
  const token = signToken({ sub: 42, name: "Tester" }, 60);
  const payload = verifyToken(token);
  assert.equal(payload.sub, 42);
  assert.equal(payload.name, "Tester");
});

test("verifyToken rejects tampered or expired tokens", () => {
  const token = signToken({ sub: 7 }, 60);
  const parts = token.split(".");
  const tampered = `${parts[0]}.${parts[1]}.tampered_sig`;
  assert.throws(() => verifyToken(tampered), /Invalid token signature/);

  const expired = signToken({ sub: 7 }, -10);
  assert.throws(() => verifyToken(expired), /Token expired/);
});

test("requireAuth rejects missing token and accepts valid Bearer token", () => {
  let statusCode = 0;
  let body = null;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(obj) {
      body = obj;
      return this;
    },
  };

  let nextCalled = false;
  requireAuth({ headers: {} }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 401);
  assert.match(body.message, /Authentication required/i);

  const token = signToken({ sub: 99, name: "Alice" }, 60);
  const req = { headers: { authorization: `Bearer ${token}` } };
  nextCalled = false;
  requireAuth(req, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(req.auth.userId, 99);
});

test("createRateLimiter blocks requests exceeding max within window", () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 2, message: "Rate limited" });
  const headers = {};
  let statusCode = 200;
  let body = null;

  const res = {
    set(k, v) {
      headers[k] = v;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(obj) {
      body = obj;
      return this;
    },
  };

  const req = { ip: "127.0.0.10" };
  let passCount = 0;

  limiter(req, res, () => { passCount += 1; });
  limiter(req, res, () => { passCount += 1; });
  limiter(req, res, () => { passCount += 1; });

  assert.equal(passCount, 2);
  assert.equal(statusCode, 429);
  assert.equal(body.message, "Rate limited");
  assert.ok(Number(headers["Retry-After"]) >= 1);
});
