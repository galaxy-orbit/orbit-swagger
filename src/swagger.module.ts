import type { OpenAPIDocument, SwaggerModuleOptions, SwaggerDocumentOptions } from './interfaces/swagger.interface';
import { DocumentBuilder } from './builder/document-builder';
import { SwaggerExplorer } from './explorer/swagger-explorer';

export class SwaggerModule {
  private static document: OpenAPIDocument | null = null;

  static createDocument(
    app: any,
    config: Omit<OpenAPIDocument, 'paths'>,
    options?: SwaggerDocumentOptions
  ): OpenAPIDocument {
    const explorer = new SwaggerExplorer();
    const controllers = this.getControllersFromApp(app, options);
    const globalPrefix = options?.ignoreGlobalPrefix
      ? ''
      : (options?.globalPrefix ?? this.readGlobalPrefix(app));

    this.document = explorer.exploreControllers(controllers, config, { ...options, globalPrefix });
    return this.document;
  }

  private static readGlobalPrefix(app: any): string {
    if (typeof app?.getGlobalPrefix === 'function') {
      const prefix = app.getGlobalPrefix();
      return typeof prefix === 'string' ? prefix : '';
    }
    return '';
  }

  static setup(path: string, app: any, document: OpenAPIDocument, options?: SwaggerModuleOptions): void {
    const globalPrefix = options?.useGlobalPrefix ? this.readGlobalPrefix(app) : '';
    const normalizedPrefix = globalPrefix ? `/${globalPrefix.replace(/^\/+|\/+$/g, '')}` : '';
    const base = path.startsWith('/') ? path : `/${path}`;
    const swaggerPath = options?.useGlobalPrefix ? `${normalizedPrefix}${base}` : base;
    const jsonPath = options?.jsonDocumentUrl
      || (options?.useGlobalPrefix ? `${normalizedPrefix}${base}/json` : `${base}/json`);

    const jsonHandler = () => new Response(JSON.stringify(document, null, 2), {
      headers: { 'Content-Type': 'application/json' },
    });
    const uiHandler = () => new Response(this.generateSwaggerUI(document, swaggerPath), {
      headers: { 'Content-Type': 'text/html' },
    });

    // Nest-style dynamic route registration. Nest applications expose
    // get(path, handler) but no getRoutes(); OrbitApplication also has a DI
    // get(token) helper (core 0.4.0+) plus getRoutes()/use(), so Orbit apps
    // always take the middleware branch below.
    if (typeof app?.get === 'function' && typeof app?.getRoutes !== 'function') {
      app.get(jsonPath, jsonHandler);
      if (options?.swaggerUiEnabled !== false) {
        app.get(swaggerPath, uiHandler);
      }
      return;
    }

    // OrbitApplication compatibility: mount a path-matching fetch middleware.
    if (typeof app?.use === 'function') {
      app.use(async (request: Request, next: () => Promise<Response>) => {
        const pathname = new URL(request.url).pathname;
        if (request.method === 'GET' && pathname === jsonPath) return jsonHandler();
        if (options?.swaggerUiEnabled !== false && request.method === 'GET' && pathname === swaggerPath) {
          return uiHandler();
        }
        return next();
      });
      return;
    }

    throw new Error('SwaggerModule.setup() requires an Orbit application with get() or use()');
  }

  private static getControllersFromApp(app: any, options?: SwaggerDocumentOptions): any[] {
    if (options?.include) {
      return options.include;
    }

    if (app.controllers) {
      return app.controllers;
    }

    if (app.getControllers) {
      return app.getControllers();
    }

    // OrbitApplication: routes carry the controller classes directly.
    if (typeof app.getRoutes === 'function') {
      const seen = new Set<any>();
      const controllers: any[] = [];
      for (const route of app.getRoutes()) {
        if (route?.controller && !seen.has(route.controller)) {
          seen.add(route.controller);
          controllers.push(route.controller);
        }
      }
      if (controllers.length > 0) return controllers;
    }

    const container = typeof app.getContainer === 'function' ? app.getContainer() : app.container;
    if (container) {
      const providers = container.providersMap ?? container.providers;
      if (providers) {
        const controllers: any[] = [];
        for (const [token] of providers) {
          if (typeof token === 'function' && token.name?.endsWith('Controller')) {
            controllers.push(token);
          }
        }
        return controllers;
      }
    }

    return [];
  }

  private static generateSwaggerUI(document: OpenAPIDocument, basePath: string): string {
    const jsonUrl = `${basePath}/json`;
    
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${document.info.title} - Swagger UI</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    html { box-sizing: border-box; overflow: -moz-scrollbars-vertical; overflow-y: scroll; }
    *, *:before, *:after { box-sizing: inherit; }
    body { margin: 0; background: #fafafa; }
    .swagger-ui .topbar { display: none; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function() {
      const ui = SwaggerUIBundle({
        url: "${jsonUrl}",
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIStandalonePreset
        ],
        plugins: [
          SwaggerUIBundle.plugins.DownloadUrl
        ],
        layout: "StandaloneLayout",
        persistAuthorization: true,
      });
      window.ui = ui;
    };
  </script>
</body>
</html>`;
  }

  static getDocument(): OpenAPIDocument | null {
    return this.document;
  }
}

export { DocumentBuilder };
