FROM node:20-bookworm-slim

# GCC/G++ (the compiler family used by Dev-C++), Java JDK, Python, SQLite
RUN apt-get update && apt-get install -y --no-install-recommends \
      gcc g++ libc6-dev make default-jdk-headless python3 sqlite3 \
    && rm -rf /var/lib/apt/lists/*

# Dev-C++ style helpers: <conio.h> with getch()/getche()/clrscr()
RUN mkdir -p /opt/shim && printf '#include <stdio.h>\n#include <stdlib.h>\nstatic inline int getch(void){return getchar();}\nstatic inline int getche(void){return getchar();}\n#define clrscr() ((void)0)\n' > /opt/shim/conio.h

RUN useradd -m -u 1001 runner
WORKDIR /app
COPY server.js ./
COPY public ./public
USER runner
ENV PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
