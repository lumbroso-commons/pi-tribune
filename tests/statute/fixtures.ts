import type {
  BashToolCallEvent,
  EditToolCallEvent,
  FindToolCallEvent,
  GrepToolCallEvent,
  LsToolCallEvent,
  ReadToolCallEvent,
  WriteToolCallEvent,
} from "@earendil-works/pi-coding-agent";

let nextId = 0;

export function bashCall(command: string): BashToolCallEvent {
  return { type: "tool_call", toolCallId: `t${nextId++}`, toolName: "bash", input: { command } };
}

export function readCall(path: string): ReadToolCallEvent {
  return { type: "tool_call", toolCallId: `t${nextId++}`, toolName: "read", input: { path } };
}

export function writeCall(path: string, content = ""): WriteToolCallEvent {
  return { type: "tool_call", toolCallId: `t${nextId++}`, toolName: "write", input: { path, content } };
}

export function editCall(path: string): EditToolCallEvent {
  return { type: "tool_call", toolCallId: `t${nextId++}`, toolName: "edit", input: { path, edits: [] } };
}

export function grepCall(pattern: string, path?: string): GrepToolCallEvent {
  return { type: "tool_call", toolCallId: `t${nextId++}`, toolName: "grep", input: path === undefined ? { pattern } : { pattern, path } };
}

export function findCall(pattern: string, path?: string): FindToolCallEvent {
  return { type: "tool_call", toolCallId: `t${nextId++}`, toolName: "find", input: path === undefined ? { pattern } : { pattern, path } };
}

export function lsCall(path?: string): LsToolCallEvent {
  return { type: "tool_call", toolCallId: `t${nextId++}`, toolName: "ls", input: path === undefined ? {} : { path } };
}
