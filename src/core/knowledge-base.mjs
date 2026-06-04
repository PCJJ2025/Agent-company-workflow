import { clone, tokenize } from "./utils.mjs";

function buildChunks(record) {
  const body = String(record.body || "");
  const parts = body
    .split(/[。！？!?]\s*|\n+/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return [
      {
        chunkId: `${record.id}-chunk-1`,
        text: body
      }
    ];
  }

  return parts.map((text, index) => ({
    chunkId: `${record.id}-chunk-${index + 1}`,
    text
  }));
}

export class KnowledgeBase {
  constructor(records = []) {
    this.records = records.map((record) => ({
      ...record,
      chunks: buildChunks(record),
      tokenIndex: tokenize(`${record.title} ${record.body} ${(record.tags || []).join(" ")}`)
    }));
  }

  search(query, { limit = 5, tags = [] } = {}) {
    const queryTokens = tokenize(query);
    const matches = [];

    for (const record of this.records) {
      if (tags.length > 0 && !tags.every((tag) => record.tags?.includes(tag))) {
        continue;
      }

      let score = 0;
      for (const token of queryTokens) {
        if (record.title.toLowerCase().includes(token)) {
          score += 3;
        }
        score += record.tokenIndex.filter((item) => item === token).length;
      }

      if (queryTokens.length === 0 || score > 0) {
        const bestChunk = record.chunks.find((chunk) => tokenize(chunk.text).some((token) => queryTokens.includes(token))) || record.chunks[0];
        matches.push({
          id: record.id,
          title: record.title,
          summary: record.summary,
          tags: record.tags,
          contentType: record.contentType,
          knowledgeCategory: record.knowledgeCategory,
          integrationTarget: record.integrationTarget,
          governanceType: record.governanceType,
          docType: record.docType,
          ownerRole: record.ownerRole,
          sensitivity: record.sensitivity,
          updatedAt: record.updatedAt,
          excerpt: bestChunk?.text || record.summary || "",
          score
        });
      }
    }

    return clone(
      matches
        .sort((a, b) => {
          if (b.score !== a.score) {
            return b.score - a.score;
          }
          return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
        })
        .slice(0, limit)
    );
  }

  async answer(query, { limit = 5, tags = [], llm = null } = {}) {
    const matches = this.search(query, { limit, tags });

    if (!llm) {
      return {
        query,
        answer: matches[0]
          ? `知识库命中《${matches[0].title}》：${matches[0].summary}`
          : `知识库中没有直接命中“${query}”的内容。`,
        citations: matches.slice(0, 3).map((item) => item.id),
        matches
      };
    }

    const completion = await llm.answerWithContext({
      query,
      matches
    });

    return {
      query,
      answer: completion.answer,
      citations: completion.citations || [],
      matches
    };
  }
}
