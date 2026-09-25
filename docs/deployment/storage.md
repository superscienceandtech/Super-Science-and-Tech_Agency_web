# Storage deployment

This describes how to configure private document storage. It does not record a completed cloud deployment.

## Development

`STORAGE_PROVIDER=local` (the development default). Objects stay in `.local/document-storage`.

## Test

`STORAGE_PROVIDER=memory` (the test default). Nothing is written to disk or to a bucket.

## Production

`NODE_ENV=production` defaults `STORAGE_PROVIDER` to `s3`. The process refuses to start the storage adapter unless all of these are set:

- `STORAGE_BUCKET` — private bucket name
- `STORAGE_REGION`
- `STORAGE_ACCESS_KEY` — least-privilege credential
- `STORAGE_SECRET_KEY`

`STORAGE_ENDPOINT` is optional and must be `https://` when set. The adapter uses path-style HTTPS requests and Signature Version 4. It does not grant public access and does not return object URLs to clients.

Do not set `STORAGE_PROVIDER=memory` in production. Do not set `local` unless `STORAGE_ALLOW_LOCAL=true` is an explicit emergency, and do not treat that as object storage.

Client uploads and downloads continue to pass through the API. The browser never receives the storage key or provider credentials.
