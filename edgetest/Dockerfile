# A small device with Yeti, llama.cpp and one model. Built and started by run.sh.
FROM ubuntu:26.04
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libssl3t64 && rm -rf /var/lib/apt/lists/*
WORKDIR /edge
ADD --checksum=sha256:6ba5cdcfdaba4168a839c376a87619314eaa0fa2722d8e2653572556d8387c1c \
  https://github.com/ggml-org/llama.cpp/releases/download/b13710/llama-b13710-bin-ubuntu-x64.tar.gz llama.tar.gz
RUN mkdir llama && tar -xzf llama.tar.gz -C llama --strip-components=1 && rm llama.tar.gz
# Only for the client, which runs in a container of its own
COPY --from=oven/bun:1.5.0-slim /usr/local/bin/bun /usr/local/bin/bun
COPY model.gguf ./
COPY yeti yeti.yaml bench.mjs ./
CMD ["./yeti", "--config", "yeti.yaml"]
