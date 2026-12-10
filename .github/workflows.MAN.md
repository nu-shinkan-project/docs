# Nightly ADR監査の利用設定

[Nightly ADR監査](workflows/nightly-adr-audit.md)は、GitHub Agentic Workflowsでdocsリポジトリの監査待ちADRを確認する。毎日03:00 JSTと手動実行に対応し、main上でのみ実行する。個人のGitHub Copilot契約を利用し、Copilot BusinessやOrganization課金の設定は必要ない。

## 個人のCopilot契約で実行する

前提は、Copilot CLIを利用できる個人のCopilot契約、docsリポジトリでのGitHub Actionsの有効化、Actions secretを登録できる権限である。

1. Copilot契約を持つ個人アカウントでfine-grained Personal Access Token（PAT）を作成する。
2. Resource ownerにその個人アカウントを選び、Account permissionsの **Copilot Requests: Read** を付ける。推論用PATにリポジトリへの書き込み権限は不要である。
3. docsリポジトリの **Settings → Secrets and variables → Actions** に、`COPILOT_GITHUB_TOKEN`というrepository secretとしてPATを登録する。
4. ワークフローをmainへ反映後、Actionsの **Nightly ADR audit → Run workflow** でmainを選んで動作を確認する。

`permissions.copilot-requests: none`は個人PATによる認証を選ぶために指定している。`write`へ変更するとOrganization課金が優先され、`COPILOT_GITHUB_TOKEN`が推論に使われなくなる。PATの期限切れ・失効時にはsecretを更新する。競合Issueの作成には、後続ジョブの`GITHUB_TOKEN`と`issues: write`を使う。メタデータの反映には専用ジョブの`GITHUB_TOKEN`と`contents: write`を使い、エージェントのリポジトリ権限は読み取り専用のままとする。

認証の詳細は[GitHub Agentic Workflowsの認証仕様](https://github.github.io/gh-aw/reference/auth/)を参照する。

## 費用と監査結果

監査対象は`status: draft`かつ`audit: pending`のADRである。対象がない場合は前処理で終了し、エージェントを起動しない。収集失敗は「対象なし」と扱わず、ジョブを失敗させる。

推論は個人契約の利用枠を消費する。初期設定は`max-ai-credits: 100`、監査の実行上限20分、エージェントジョブ全体の上限30分である。上限で監査が中断された場合は、結果と利用量を確認してからMarkdownの設定を調整する。フレームワークの脅威検出には別途25 AI Creditsの上限を設定している。これらは各実行の推論予算であり、月額請求の上限ではない。GitHub Actionsの利用枠・課金はCopilotとは別である。アカウント側の支出設定も確認する。

- 実行サマリーに日本語の監査結果を表示する。
- `adr-audit-result` artifactに、基準コミット、監査前metadata、対象一覧、監査後metadata、更新patch、報告書を14日間保存する。対象なし・失敗時には存在するファイルだけを保存する。
- 合格時は`accepted / passed`、競合時は`draft / conflict`とし、採用したADRによる置換先は`superseded`へ更新する。評価不能な対象は通過扱いにしない。
- 変更は既存ADRのfront matterの`status`・`audit`に限定し、検証に失敗した場合は競合Issueの作成へ進まない。
- 競合IssueはADR IDを使って既存のopen Issueとの重複を防ぐ。エージェントの成功とフレームワークの脅威検出の通過後に、専用ジョブで作成する。

patchは`persist-metadata`ジョブが自動でcommit・pushし、mainへ直接反映する。監査・脅威検出・競合Issue作成の成功後に、新しいcheckoutでpatchを適用し、監査前に保存した基準コミットと対象一覧を使って再検証する。許可する変更は既存ADRの`status`・`audit`だけで、本文・他のmetadata・ファイルの追加削除やモード変更は反映しない。差分がなければcommit・pushを省略する。

監査開始後にmainが進んだ場合は反映を失敗させ、古い監査結果をrebaseやforce-pushしない。mainで新しいworkflow実行を開始して再監査する。push時に競合や権限エラーが起きた場合もジョブを失敗させる。成功時は実行サマリーに反映したコミットへのリンクを表示し、patchと報告書もartifactに保持する。

mainへの反映には、リポジトリのルールで`GITHUB_TOKEN`による直接pushが許可されている必要がある。PRや承認を必須にする場合は、ルールに対応する反映方式へ変更する。`GITHUB_TOKEN`によるpushは通常のpush起点のworkflowを起動しない（[GitHubの実行トリガー仕様](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow#triggering-a-workflow-from-a-workflow)）。

## ワークフローを編集・再生成する

編集元は[Markdown定義](workflows/nightly-adr-audit.md)、GitHub Actionsが実行するのは[生成されたlockファイル](workflows/nightly-adr-audit.lock.yml)である。lockファイルは直接編集しない。

GitHub CLIに、このワークフローの生成に用いた`gh-aw v1.4.8`をインストールする。

```sh
gh extension install github/gh-aw --pin v1.4.8
```

docsリポジトリのルートでMarkdownを編集した後、再生成する。

```sh
gh aw compile nightly-adr-audit
```

Markdown、`.lock.yml`、ActionのSHAを固定する`.github/aw/actions-lock.json`を変更に含める。`.gitattributes`はlockファイルを生成物として扱う。コンパイラ更新時には再生成された差分と認証・権限も確認する。

新しいActionやsecretの追加についてコンパイラが警告した場合は、その用途・権限・送信先を確認したうえで`gh aw compile nightly-adr-audit --approve`を実行する。初期構成では既存のpnpmセットアップを再利用し、追加する実行基盤はGitHub公式の`github/gh-aw-actions/setup`である。手動登録が必要なsecretは`COPILOT_GITHUB_TOKEN`のみで、推論用としてフレームワークへ渡す。
