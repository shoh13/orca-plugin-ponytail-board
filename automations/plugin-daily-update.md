# プラグイン定期更新（pstack・mattpocock・agy）

## メタ情報

- **スケジュール**: 毎日 04:00 (`FREQ=DAILY;BYHOUR=4;BYMINUTE=0`)
- **タイムゾーン**: `Asia/Tokyo`
- **エージェント**: `claude`
- **Precheck**: なし

## プロンプト

```text
毎日の plugin 更新を行う。順に実行: claude plugin marketplace update cursor-plugins; claude plugin marketplace update claude-plugins-official; claude plugin update pstack@cursor-plugins; claude plugin update mattpocock-skills@claude-plugins-official; agy plugin import claude --force。各コマンドの終了コードと、版が変わったか（前後の claude plugin list と agy plugin list の版）を記録する。版が変わった時、または失敗があった時は詳細を報告する。変更も失敗もなければ「変更なし」と1行だけで終える。失敗は失敗としてそのまま書く。
```
