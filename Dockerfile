# Static-only image: nothing to build, nothing to configure.
FROM nginx:1.27-alpine
COPY index.html styles.css app.js debug-chat.js /usr/share/nginx/html/
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
