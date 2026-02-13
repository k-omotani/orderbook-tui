# Order Book TUI Viewer

L2 オーダーブックをリアルタイム表示する CLI/TUI ツール。
gRPC ストリーミングでマーケットデータを購読し、React Ink で描画します。

## 構成

```
/md-proto        : Protobuf 定義
/md-publisher    : Go 製 test publisher（板データ生成・配信）
/md-viewer       : React Ink 製 viewer（購読・描画）
```

## 前提条件

- Node.js >= 18
- Go >= 1.21
- [Buf CLI](https://buf.build/docs/installation)

## セットアップ

### 1. 依存関係のインストール

```bash
# npm 依存関係
cd md-viewer && npm install && cd ..

# Go 依存関係
cd md-publisher && go mod download && cd ..
```

### 2. コード生成

```bash
make generate
```

## 起動方法

### Publisher を起動

```bash
make run-publisher
```

または直接実行:

```bash
cd md-publisher && go run . --symbol=TEST --addr=:50051 --tickSize=1 --levels=20
```

### Viewer を起動（別ターミナル）

```bash
make run-viewer
```

または直接実行:

```bash
cd md-viewer && npm run dev -- --symbol=TEST --addr=localhost:50051 --levels=15
```

## オプション

### Publisher (md-publisher)

| オプション   | デフォルト | 説明                     |
| ------------ | ---------- | ------------------------ |
| `--symbol`   | TEST       | 配信する銘柄コード       |
| `--addr`     | :50051     | リッスンアドレス         |
| `--tickSize` | 1          | 価格のティックサイズ     |
| `--levels`   | 20         | 生成する板のレベル数     |
| `--interval` | 100ms      | デルタ更新の送信間隔     |

### Viewer (md-viewer)

| オプション       | デフォルト      | 説明                       |
| ---------------- | --------------- | -------------------------- |
| `--symbol`, `-s` | TEST            | 購読する銘柄コード         |
| `--addr`, `-a`   | localhost:50051 | 接続先アドレス             |
| `--levels`, `-l` | 15              | 表示する板のレベル数       |
| `--tickSize`, `-t` | 1             | 価格表示用ティックサイズ   |

## キー操作

| キー | 動作       |
| ---- | ---------- |
| `q`  | 終了       |
| `r`  | 再接続     |

## アーキテクチャ

### DataSource インターフェース

Viewer はデータソースを抽象化しており、将来的に FIX gateway など別のソースに差し替え可能です。

```typescript
interface DataSource {
  subscribe(symbol: string): AsyncIterable<BookEvent>;
  cancel(): void;
}
```

### プロトコル

- gRPC server-streaming を使用
- 接続時に最初の 1 通で BookSnapshot を送信
- 以降は定期的に BookDelta を送信
- `event_seq` で順序管理（ギャップ検知用）

## 開発

```bash
# ビルド
make build

# フォーマット
make fmt

# Lint
make lint

# クリーンアップ
make clean
```
