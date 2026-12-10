---
name: Nightly ADR audit
description: Audit pending draft ADRs and automatically commit validated metadata changes to main.
on:
  schedule:
    # 03:00 JST
    - cron: "0 18 * * *"
  workflow_dispatch:
if: github.ref == 'refs/heads/main'
permissions:
  contents: read
  # Use the personal COPILOT_GITHUB_TOKEN secret, never organization billing.
  copilot-requests: none
concurrency:
  group: nightly-adr-audit
  cancel-in-progress: false
engine: copilot
timeout-minutes: 20
max-ai-credits: 100
network:
  allowed: [defaults]
tools:
  edit:
  bash: ["node:*", "rg:*", "cat:*", "ls:*"]
safe-outputs:
  create-issue: false
  require-agent-success: true
  threat-detection:
    max-ai-credits: 25
  noop:
    report-as-issue: false
  report-failure-as-issue: false
  report-failed-jobs: false
steps:
  - uses: actions/checkout@v7
    with:
      ref: ${{ github.sha }}
      persist-credentials: false
  - uses: actions/setup-node@v7
    with:
      node-version: "24"
  - uses: pnpm/action-setup@v6.1.0
    with:
      package_json_file: .agents/skills/context-discovery/package.json
  - name: Install metadata collection dependencies
    run: pnpm --dir .agents/skills/context-discovery install --frozen-lockfile
pre-agent-steps:
  - uses: actions/download-artifact@v8
    with:
      name: adr-audit-input
      path: ${{ runner.temp }}
  - name: Prepare agent input
    run: |
      mkdir -p /tmp/gh-aw/adr-audit
      cp "$RUNNER_TEMP/adr-audit-targets.json" /tmp/gh-aw/adr-audit/adr-audit-targets.json
post-steps:
  - name: Validate and collect ADR changes
    if: success()
    run: |
      # Refuse changes to tracked code before executing repository scripts.
      git diff --exit-code HEAD -- . ':!ADR/'
      node .github/actions/report-adr-conflicts/check-audit-changes.mjs
      git diff --binary HEAD -- ADR/ > "$RUNNER_TEMP/adr-audit.patch"
      node .agents/skills/context-discovery/scripts/collect-frontmatter.mjs \
        --docs-root . --path docs:ADR > "$RUNNER_TEMP/adr-audit-metadata.json"
      git diff --stat HEAD -- ADR/
  - name: Publish audit report
    if: always()
    run: |
      if test -s /tmp/gh-aw/adr-audit/adr-audit-report.md; then
        cp /tmp/gh-aw/adr-audit/adr-audit-report.md "$RUNNER_TEMP/adr-audit-report.md"
        cat "$RUNNER_TEMP/adr-audit-report.md" >> "$GITHUB_STEP_SUMMARY"
      else
        echo "ADR audit did not produce a report. Check the agent logs." >> "$GITHUB_STEP_SUMMARY"
        exit 1
      fi
  - uses: actions/upload-artifact@v7
    if: always()
    with:
      name: adr-audit-result
      path: |
        ${{ runner.temp }}/adr-audit-base.txt
        ${{ runner.temp }}/adr-audit-before.json
        ${{ runner.temp }}/adr-audit-targets.json
        ${{ runner.temp }}/adr-audit-metadata.json
        ${{ runner.temp }}/adr-audit.patch
        ${{ runner.temp }}/adr-audit-report.md
      retention-days: 14
jobs:
  prepare:
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    outputs:
      has-targets: ${{ steps.targets.outputs.has-targets }}
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.sha }}
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: "24"
      - uses: pnpm/action-setup@v6.1.0
        with:
          package_json_file: .agents/skills/context-discovery/package.json
      - name: Install metadata collection dependencies
        run: pnpm --dir .agents/skills/context-discovery install --frozen-lockfile
      - name: Collect and select audit targets
        run: |
          git rev-parse HEAD > "$RUNNER_TEMP/adr-audit-base.txt"
          node .agents/skills/context-discovery/scripts/collect-frontmatter.mjs \
            --docs-root . --path docs:ADR > "$RUNNER_TEMP/adr-audit-before.json"
          node .agents/skills/adr-audit/scripts/select-adr-audit-targets.mjs \
            --input "$RUNNER_TEMP/adr-audit-before.json" > "$RUNNER_TEMP/adr-audit-targets.json"
      - name: Check whether audit targets exist
        id: targets
        uses: actions/github-script@v9
        with:
          script: |
            const fs = require('node:fs/promises');
            const path = require('node:path');
            const targets = JSON.parse(await fs.readFile(path.join(process.env.RUNNER_TEMP, 'adr-audit-targets.json'), 'utf8'));
            core.setOutput('has-targets', targets.length > 0 ? 'true' : 'false');
            core.info(`ADR audit targets: ${targets.length}`);
            if (targets.length === 0) {
              const message = '監査対象のADRがないため、監査をスキップしました。';
              await fs.writeFile(path.join(process.env.RUNNER_TEMP, 'adr-audit-report.md'), message + '\n');
              await core.summary.addRaw(message).write();
            }
      - uses: actions/upload-artifact@v7
        with:
          name: ${{ steps.targets.outputs.has-targets == 'true' && 'adr-audit-input' || 'adr-audit-result' }}
          path: |
            ${{ runner.temp }}/adr-audit-base.txt
            ${{ runner.temp }}/adr-audit-before.json
            ${{ runner.temp }}/adr-audit-targets.json
            ${{ runner.temp }}/adr-audit-report.md
          retention-days: 14
  agent:
    needs: prepare
    if: needs.prepare.outputs.has-targets == 'true'
    timeout-minutes: 30
  report-conflicts:
    needs: [prepare, agent, detection]
    if: needs.prepare.outputs.has-targets == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
      issues: write
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.sha }}
          persist-credentials: false
      - uses: actions/download-artifact@v8
        with:
          name: adr-audit-result
          path: ${{ runner.temp }}/adr-audit
      - name: Create issues for conflicting ADRs
        uses: ./.github/actions/report-adr-conflicts
        with:
          result-directory: ${{ runner.temp }}/adr-audit
  persist-metadata:
    needs: [prepare, agent, detection, report-conflicts]
    if: github.ref == 'refs/heads/main' && needs.prepare.outputs.has-targets == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.sha }}
          persist-credentials: true
      - uses: actions/setup-node@v7
        with:
          node-version: "24"
      - uses: pnpm/action-setup@v6.1.0
        with:
          package_json_file: .agents/skills/context-discovery/package.json
      - name: Install metadata validation dependencies
        run: pnpm --dir .agents/skills/context-discovery install --frozen-lockfile
      # Use the original prepare artifact for the base and allowed targets.
      - uses: actions/download-artifact@v8
        with:
          name: adr-audit-input
          path: ${{ runner.temp }}
      - uses: actions/download-artifact@v8
        with:
          name: adr-audit-result
          path: ${{ runner.temp }}/adr-audit-result
      - name: Apply and validate audit patch
        id: patch
        shell: bash
        run: |
          set -euo pipefail
          patch="$RUNNER_TEMP/adr-audit-result/adr-audit.patch"
          if [[ ! -f "$patch" ]]; then
            echo "::error::The audit result artifact is missing adr-audit.patch."
            exit 1
          fi
          if [[ ! -s "$patch" ]]; then
            echo "changed=false" >> "$GITHUB_OUTPUT"
            echo "メタデータの変更がないため、commit・pushをスキップしました。" >> "$GITHUB_STEP_SUMMARY"
            exit 0
          fi
          base=$(cat "$RUNNER_TEMP/adr-audit-base.txt")
          if [[ "$base" != "$GITHUB_SHA" ]]; then
            echo "::error::Audit base does not match the workflow commit."
            exit 1
          fi
          git fetch --no-tags origin main
          if [[ "$(git rev-parse FETCH_HEAD)" != "$base" ]]; then
            echo "::error::main changed after the audit started. Start a new workflow run on main."
            exit 1
          fi
          git apply --check --index "$patch"
          git apply --index "$patch"
          # Reject edits to validation code before running it.
          git diff --exit-code HEAD -- . ':!ADR/'
          node .github/actions/report-adr-conflicts/check-audit-changes.mjs
          if git diff --cached --quiet; then
            echo "changed=false" >> "$GITHUB_OUTPUT"
            echo "適用後の差分がないため、commit・pushをスキップしました。" >> "$GITHUB_STEP_SUMMARY"
          else
            git diff --cached --stat
            echo "changed=true" >> "$GITHUB_OUTPUT"
          fi
      - name: Commit and push metadata to main
        if: steps.patch.outputs.changed == 'true'
        shell: bash
        run: |
          set -euo pipefail
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git commit -m "chore(docs): apply ADR audit metadata" \
            -m "Audit run: $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
          # A normal push rejects concurrent updates; never force or rebase audit results.
          git push origin HEAD:refs/heads/main
          commit=$(git rev-parse HEAD)
          echo "メタデータ更新をmainへ反映しました: [$commit]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/commit/$commit)" >> "$GITHUB_STEP_SUMMARY"
---

# Nightly ADR監査

このcheckoutはdocsリポジトリのmainです。
AGENTS.mdとcontext-discoveryの手順に従い、
`.agents/skills/adr-audit/SKILL.md`を読んでNightly監査を実行してください。

## 監査対象と変更範囲

- `/tmp/gh-aw/adr-audit/adr-audit-targets.json`のJSON配列に記録されたADRだけを監査対象にします。
- 他のADRは比較用に参照できます。採用したADRの`supersedes`が示すaccepted ADRは、スキルに従ってsupersededへ更新します。
- 編集は既存ADRのfront matterの`status`と`audit`に限定します。本文や他のファイルを変更しないでください。
- metadata検証だけで合格にせず、対象・関連ADRの全文を比較してください。評価できなかった対象は通過扱いにしません。
- 更新差分はartifactに保存され、後続の専用ジョブが検証後にmainへ自動commit・pushします。エージェント自身はgit commit、push、PR作成、Issue作成を行わないでください。競合Issueも後続ジョブが重複を確認して作成します。

## 結果の保存

日本語の監査報告を`/tmp/gh-aw/adr-audit/adr-audit-report.md`へ保存してください。
対象、監査結果と根拠、metadataの更新、未評価の範囲を記載します。
実行や検証ができない場合は成功と報告せず、理由を明記してください。

報告の保存後、エージェントによるGitHubへの直接操作は不要なので、
`noop`ツールを呼び出して「監査結果をartifact用に保存した」旨を報告してください。
監査を完了できない場合は`report_incomplete`で理由を報告してください。
