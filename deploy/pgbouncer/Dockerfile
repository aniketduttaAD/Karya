FROM docker.io/library/debian:trixie-slim
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends pgbouncer && rm -rf /var/lib/apt/lists/* /etc/ssl/private/ssl-cert-snakeoil.key
COPY pgbouncer.ini /etc/pgbouncer/pgbouncer.ini
COPY --chmod=755 entrypoint.sh /entrypoint.sh
USER postgres
ENTRYPOINT ["/entrypoint.sh"]
