---
name: docs-audit
description: "指定した文書の現状を文書運用規則・品質要件・参照先と照合して監査する。基本metadata検証コマンドを提供する。"
---

# 参照資料について

このスキルの `references/docs` はdocsルートへのシンボリックリンクである。docs内の文書・他スキルはこの入口から参照する。文書内の相対参照はdocs内で完結させる。循環を避けるため、`references/docs` は一括再帰探索の対象にせず、必要な文書へのリンクを辿る。

# 文書の現状監査

[文脈探索](references/docs/.agents/skills/context-discovery/SKILL.md)で確認した規約と対象範囲を使う。

1. 依頼された文書・範囲と監査観点を確認する。[文書運用規則](references/docs/policy/documentation.md)・[執筆要件](references/docs/instructions/documentation/writing-documents.md)を根拠に、文書種別・metadata・本文の品質・他文書との整合・参照先を確認する。
2. metadata検査にはcontext-discoveryの収集JSONを[検証コマンド](references/metadata-validation.md)に渡す。ADR固有のmetadata検査が必要なら[check-adr-metadata.mjs](references/docs/.agents/skills/adr-audit/scripts/check-adr-metadata.mjs)も使える。本文・リンク・設計との整合は別に読む。分類不明や補助警告だけで規約違反と断定しない。
3. 現状の適合、不整合、評価できなかった範囲を、対象パスと根拠とともに報告する。
