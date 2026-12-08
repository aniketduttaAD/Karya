FROM docker.io/pgvector/pgvector:pg18
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends pgbackrest ca-certificates && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /var/lib/pgbackrest && chown postgres:postgres /var/lib/pgbackrest
COPY pgbackrest.conf /etc/pgbackrest.conf
COPY --chmod=755 00-roles.sh /docker-entrypoint-initdb.d/00-roles.sh
COPY --chmod=755 backup-loop.sh /usr/local/bin/backup-loop
