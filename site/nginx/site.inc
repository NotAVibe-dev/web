# Headers on every site response (Worker: siteHeaders). The values come from the maps in
# default.conf.template; an empty value sends nothing. "always" so 404s get them too, as they do today.
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy $site_referrer_policy always;
add_header X-Frame-Options $site_frame_options always;
add_header Permissions-Policy $site_permissions_policy always;
add_header Content-Security-Policy $site_csp always;

# What GitHub Pages sends today, so the edge and browsers cache the site exactly as before.
add_header Access-Control-Allow-Origin "*" always;
expires 10m;
gzip on;
gzip_vary on;
gzip_types text/css application/javascript text/javascript image/svg+xml application/json text/plain application/xml text/xml application/manifest+json;
# Pages labels text as UTF-8.
charset utf-8;
charset_types text/css text/plain text/xml application/javascript application/xml application/json application/manifest+json;
