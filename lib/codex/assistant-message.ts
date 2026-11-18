interface MemoryReference {
  location: string;
  note?: string;
}

export interface AssistantMessageDisplay {
  body: string;
  memory?: {
    references: MemoryReference[];
    threadIds: string[];
  };
}

// Only match a complete footer starting on its own line. Inline tag examples
// and markup inside a closed Markdown code fence stay in the answer.
const memoryFooter =
  /(?:^|\r?\n)<oai-mem-citation>\s*<citation_entries>([^<>]*)<\/citation_entries>\s*<rollout_ids>([^<>]*)<\/rollout_ids>\s*<\/oai-mem-citation>\s*$/;

function nonEmptyLines(value: string): string[] {
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

export function parseAssistantMessage(text: string): AssistantMessageDisplay {
  const match = memoryFooter.exec(text);
  if (!match) return { body: text };

  const references = nonEmptyLines(match[1]).map((line): MemoryReference => {
    const separator = "|note=[";
    const index = line.indexOf(separator);
    if (index < 0 || !line.endsWith("]")) return { location: line };
    return {
      location: line.slice(0, index),
      note: line.slice(index + separator.length, -1),
    };
  });

  return {
    body: text.slice(0, match.index).trimEnd(),
    memory: { references, threadIds: nonEmptyLines(match[2]) },
  };
}
