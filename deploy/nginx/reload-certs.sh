#!/bin/sh
# Reload now and then to pick up renewed certificates.
(while sleep 6h; do nginx -s reload; done) &
