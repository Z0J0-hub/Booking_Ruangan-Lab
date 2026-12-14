FROM alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2
RUN apk add --no-cache --upgrade nftables=1.1.5-r2 busybox busybox-binsh ssl_client
USER 0:0
ENTRYPOINT ["nft"]
