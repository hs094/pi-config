export interface NvimAnnotation {
  file?: string;
  line?: number;
  comment: string;
}

function luaString(value: string): string {
  return `"${[...Buffer.from(value, "utf8")].map((byte) => `\\${String(byte).padStart(3, "0")}`).join("")}"`;
}

function annotationTable(annotations: NvimAnnotation[]): string {
  return `{ ${annotations.filter((item) => item.file && item.line).map((item) =>
    `{ file = ${luaString(item.file!)}, line = ${item.line}, comment = ${luaString(item.comment.replace(/[\r\n]+/g, " "))} }`,
  ).join(", ")} }`;
}

const NOTE_RENDERER = `local function note_lines(item)
  local box_width = math.max(16, math.min(66, vim.api.nvim_win_get_width(0) - 4))
  local content_width = box_width - 4
  local function wrap(text, limit)
    local result, part = {}, ""
    for index = 0, vim.fn.strchars(text) - 1 do
      local char = vim.fn.strcharpart(text, index, 1)
      if part ~= "" and vim.fn.strdisplaywidth(part .. char) > limit then
        table.insert(result, part)
        part = char
      else
        part = part .. char
      end
    end
    if part ~= "" or #result == 0 then table.insert(result, part) end
    return result
  end
  local lines = {
    {{ "┌" .. string.rep("┄", box_width - 2) .. "┐", "DiagnosticWarn" }},
  }
  for _, part in ipairs(wrap(item.comment, content_width)) do
    table.insert(lines, {{ "┊ ", "DiagnosticWarn" }, { part, "Normal" },
      { string.rep(" ", math.max(0, content_width - vim.fn.strdisplaywidth(part))), "Normal" }, { " ┊", "DiagnosticWarn" }})
  end
  table.insert(lines, {{ "└" .. string.rep("┄", box_width - 2) .. "┘", "DiagnosticWarn" }})
  return lines
end

local function show_note(buf, item, namespace)
  vim.api.nvim_buf_set_extmark(buf, namespace, item.line - 1, 0, {
    virt_lines = note_lines(item),
    virt_lines_above = false,
    priority = 200
  })
end
`;

export function buildNvimAnnotationScript(annotations: NvimAnnotation[]): string {
  return `local annotations = ${annotationTable(annotations)}
local namespace = vim.api.nvim_create_namespace("pi-terminal-annotations")
${NOTE_RENDERER}
vim.api.nvim_create_autocmd("BufReadPost", {
  callback = function(event)
    local filename = vim.fn.fnamemodify(vim.api.nvim_buf_get_name(event.buf), ":p")
    for _, item in ipairs(annotations) do
      if filename == item.file then show_note(event.buf, item, namespace) end
    end
  end
})
`;
}

export function buildNvimAddAnnotationScript(annotation: NvimAnnotation): string {
  return `local item = (${annotationTable([annotation])})[1]
local namespace = vim.api.nvim_create_namespace("pi-terminal-annotations")
${NOTE_RENDERER}
for _, buf in ipairs(vim.api.nvim_list_bufs()) do
  if vim.api.nvim_buf_is_loaded(buf) and vim.fn.fnamemodify(vim.api.nvim_buf_get_name(buf), ":p") == item.file then
    show_note(buf, item, namespace)
  end
end
`;
}
