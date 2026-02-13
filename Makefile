.PHONY: all generate build install run-publisher run-viewer clean

# デフォルトターゲット
all: generate build

# Protobufコード生成
generate:
	PATH="$$PATH:$$(pwd)/md-viewer/node_modules/.bin" buf generate

# ビルド
build: build-publisher build-viewer

build-publisher:
	cd md-publisher && go build -o ../bin/md-publisher .

build-viewer:
	cd md-viewer && npm run build

# 依存関係インストール
install:
	cd md-viewer && npm install
	cd md-publisher && go mod download

# Publisher 起動（開発用）
run-publisher:
	cd md-publisher && go run . --symbols=TEST1,TEST2,TEST3 --addr=:50051 --tickSize=1 --levels=20

# Viewer 起動（開発用）
run-viewer:
	cd md-viewer && npm run dev -- --symbols=TEST1,TEST2,TEST3 --addr=localhost:50051 --levels=15 --tickSize=1

# クリーンアップ
clean:
	rm -rf bin/
	rm -rf md-publisher/gen/
	rm -rf md-viewer/src/gen/
	rm -rf md-viewer/dist/

# フォーマット
fmt:
	cd md-publisher && go fmt ./...

# Lint
lint:
	cd md-publisher && go vet ./...
	cd md-viewer && npx tsc --noEmit
