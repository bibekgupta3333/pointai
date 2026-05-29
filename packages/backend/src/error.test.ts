import { describe, it, expect } from "vitest";
import { AppError } from "./error.js";

describe("AppError", () => {
  it("creates an error with code and message", () => {
    const err = new AppError({ code: "TEST_ERR", message: "Something went wrong" });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("AppError");
    expect(err.code).toBe("TEST_ERR");
    expect(err.message).toBe("Something went wrong");
    expect(err.recoverable).toBe(false);
    expect(err.suggestedActions).toEqual([]);
    expect(err.debug).toBeUndefined();
  });

  it("sets recoverable flag", () => {
    const err = new AppError({ code: "RECOVERABLE", message: "Try again", recoverable: true });
    expect(err.recoverable).toBe(true);
  });

  it("attaches suggested actions", () => {
    const actions = ["Check your API key", "Restart the app"];
    const err = new AppError({ code: "AUTH_FAIL", message: "Auth failed", suggestedActions: actions });
    expect(err.suggestedActions).toEqual(actions);
  });

  it("attaches debug metadata", () => {
    const debug = { endpoint: "https://api.example.com", statusCode: 401 };
    const err = new AppError({ code: "HTTP_ERR", message: "Request failed", debug });
    expect(err.debug).toEqual(debug);
  });

  it("serializes to JSON via toJSON", () => {
    const err = new AppError({
      code: "SOME_ERR",
      message: "oh no",
      recoverable: true,
      suggestedActions: ["action 1"],
    });
    const json = err.toJSON();
    expect(json).toEqual({
      code: "SOME_ERR",
      message: "oh no",
      recoverable: true,
      suggestedActions: ["action 1"],
    });
  });
});
