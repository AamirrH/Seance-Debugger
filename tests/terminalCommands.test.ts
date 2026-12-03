import { describe, it, expect } from "vitest";
import { parseTerminalInput } from "../src/terminalCommands";

describe("parseTerminalInput", () => {
  it("recognises 'help'", () => {
    expect(parseTerminalInput("help").type).toBe("help");
    expect(parseTerminalInput("?").type).toBe("help");
  });

  it("recognises 'autopsy'", () => {
    expect(parseTerminalInput("autopsy").type).toBe("autopsy");
    expect(parseTerminalInput("timeline").type).toBe("autopsy");
  });

  it("recognises 'cause'", () => {
    expect(parseTerminalInput("cause").type).toBe("cause");
    expect(parseTerminalInput("why").type).toBe("cause");
  });

  it("recognises 'banish'", () => {
    expect(parseTerminalInput("banish").type).toBe("banish");
    expect(parseTerminalInput("clear").type).toBe("banish");
  });

  it("recognises 'line N' and extracts lineNo", () => {
    const cmd = parseTerminalInput("line 42");
    expect(cmd.type).toBe("line");
    expect(cmd.lineNo).toBe(42);
  });

  it("recognises 'export'", () => {
    expect(parseTerminalInput("export").type).toBe("export");
    expect(parseTerminalInput("certificate").type).toBe("export");
  });

  it("treats unknown input as ghost question", () => {
    expect(parseTerminalInput("why did you crash?").type).toBe("ghost");
    expect(parseTerminalInput("what is the root cause").type).toBe("ghost");
    expect(parseTerminalInput("line foo").type).toBe("ghost");
  });

  it("is case-insensitive", () => {
    expect(parseTerminalInput("HELP").type).toBe("help");
    expect(parseTerminalInput("Autopsy").type).toBe("autopsy");
    expect(parseTerminalInput("LINE 7").type).toBe("line");
  });
});
