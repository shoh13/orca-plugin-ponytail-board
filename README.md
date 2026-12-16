# Ponytail ボード

Ponytail のローカル Band 台帳を集計し、Orca の右サイドバーに表示するプラグインです。

## 導入と起動

```sh
orca plugin install https://github.com/shoh13/orca-plugin-ponytail-board
```

初回インストール時は権限と承認コマンドが出力されるため、内容を確認して `--approve <fingerprint>` を付けて再実行します。インストール後、次のコマンドでパネルを開きます。

```sh
orca plugin open shoh13.ponytail-board --panel board
```

## 検証

```sh
orca plugin types .
tsc -p . --noEmit
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
```
