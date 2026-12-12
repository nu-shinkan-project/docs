---
name: docs-audit
description: "指定した文書の現状を文書運用規則・品質要件・参照先と照合して監査する。基本metadata検証コマンドを提供する。"
---

`references/docs` はdocsルートへのsymlink。参照はここから辿り、循環を避けるため一括再帰探索から除外する。

# 文書の現状監査

[文脈探索](references/docs/.agents/skills/context-discovery/SKILL.md)で確認した規約を使う。

1. 依頼された文書・範囲と監査観点を確認する。[文書運用規則](references/docs/policy/documentation.md)・[執筆要件](references/docs/instructions/documentation/writing-documents.md)を根拠に、文書種別・metadata・本文の品質・他文書との整合・参照先を確認する。
2. metadata検査にはcontext-discoveryの収集JSONを[検証コマンド](references/metadata-validation.md)に渡す。ADR固有のmetadata検査が必要なら[check-adr-metadata.mjs](references/docs/.agents/skills/adr-audit/scripts/check-adr-metadata.mjs)も使える。本文・リンク・設計との整合は別に読む。分類不明や補助警告だけで規約違反と断定しない。
3. 現状の適合、不整合、評価できなかった範囲を、対象パスと根拠とともに報告する。
