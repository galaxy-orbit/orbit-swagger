import { describe, test, expect } from 'bun:test';
import 'reflect-metadata';
import { DocumentBuilder } from './builder/document-builder';
import { SwaggerExplorer } from './explorer/swagger-explorer';
import { ApiTags, ApiOperation, ApiResponse, ApiExcludeEndpoint, ApiBearerAuth, ApiProperty } from './decorators/api.decorators';
import { Controller, Get, Post, Injectable } from '@galaxy-stack/orbit-core';

describe('DocumentBuilder', () => {
  test('fluent API assembles a valid OpenAPI document', () => {
    const doc = new DocumentBuilder()
      .setTitle('Orbit API')
      .setDescription('The Orbit framework API')
      .setVersion('0.1.0')
      .setContact('Galaxy', 'https://galaxy.dev', 'hi@galaxy.dev')
      .setLicense('MIT', 'https://opensource.org/licenses/MIT')
      .addServer('https://api.orbit.dev', 'Production')
      .addServer('http://localhost:3000', 'Development')
      .addTag('users', 'User management')
      .setExternalDoc('Guides', 'https://docs.orbit.dev')
      .build();

    expect(doc.openapi).toBe('3.0.3');
    expect(doc.info.title).toBe('Orbit API');
    expect(doc.info.version).toBe('0.1.0');
    expect(doc.servers).toHaveLength(2);
    expect(doc.tags![0].name).toBe('users');
    expect(doc.externalDocs!.url).toBe('https://docs.orbit.dev');
  });

  test('addBearerAuth registers a bearer security scheme', () => {
    const doc = new DocumentBuilder().addBearerAuth().build();
    expect(doc.components!.securitySchemes!.bearer).toMatchObject({ type: 'http', scheme: 'bearer' });
  });
});

describe('SwaggerExplorer (with real Orbit decorators)', () => {
  const { ApiExcludeEndpoint } = require('./decorators/api.decorators');

  @Controller('/users')
  @ApiTags('users')
  class UsersController {
    @Get('/')
    @ApiOperation({ summary: 'List users' })
    @ApiResponse({ status: 200, description: 'The list of users' })
    list() {}

    @Get('/hidden')
    @ApiExcludeEndpoint()
    hidden() {}

    @Post('/')
    @ApiOperation({ summary: 'Create user' })
    create() {}
  }

  test('builds paths from decorated Orbit controllers', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' }, tags: [], servers: [] } as any;
    const doc = new SwaggerExplorer().exploreControllers([UsersController], base as any);
    const paths = Object.keys(doc.paths);
    expect(paths).toContain('/users');
    expect(doc.paths['/users'].get).toBeDefined();
    expect(doc.paths['/users'].post).toBeDefined();
  });

  test('excluded methods are skipped', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' }, tags: [], servers: [] } as any;
    const doc = new SwaggerExplorer().exploreControllers([UsersController], base as any);
    expect(doc.paths['/users/hidden']).toBeUndefined();
  });

  test('controller tags apply to operations', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' }, tags: [] } as any;
    const doc = new SwaggerExplorer().exploreControllers([UsersController], base as any);
    const get = doc.paths['/users'].get as any;
    expect(get.tags).toContain('users');
    expect(get.operationId).toBe('UsersController_list');
  });
});

describe('ApiProperty schema generation', () => {
  test('registers schema property metadata', () => {
    class CreateUserDto {
      @ApiProperty({ type: 'string' })
      name: string = '';

      @ApiProperty({ type: 'number', required: false })
      age: number = 0;
    }
    const props = Reflect.getMetadata('swagger:property', CreateUserDto) as Map<string, any>;
    expect(props).toBeDefined();
    expect(props.get('name').type).toBe('string');
    expect(props.get('age').required).toBe(false);
  });
});


describe('SwaggerModule with OrbitApplication-like objects', () => {
  const { SwaggerModule } = require('./swagger.module');

  @Controller('/users')
  @ApiTags('users')
  class UsersController {
    @Get('/')
    list() {}
  }

  test('createDocument collects controllers from app.getRoutes()', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' } } as any;
    const fakeApp = {
      getRoutes: () => [{ controller: UsersController }, { controller: UsersController }],
    };
    const doc = SwaggerModule.createDocument(fakeApp, base);
    expect(Object.keys(doc.paths)).toContain('/users');
  });

  test('createDocument falls back to container.providersMap', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' } } as any;
    const fakeApp = {
      getContainer: () => ({ providersMap: new Map([[UsersController, {}]]) }),
    };
    const doc = SwaggerModule.createDocument(fakeApp, base);
    expect(Object.keys(doc.paths)).toContain('/users');
  });

  test('setup mounts a middleware when app.get() is unavailable', async () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' } } as any;
    const doc = SwaggerModule.createDocument({ getRoutes: () => [{ controller: UsersController }] }, base);
    const middlewares: any[] = [];
    const fakeApp = { use: (fn: any) => middlewares.push(fn) };
    SwaggerModule.setup('api-docs', fakeApp, doc);
    expect(middlewares).toHaveLength(1);
    const jsonRes = await middlewares[0](new Request('http://localhost/api-docs/json'), () => new Response('next'));
    expect(jsonRes.headers.get('content-type')).toContain('application/json');
    const uiRes = await middlewares[0](new Request('http://localhost/api-docs'), () => new Response('next'));
    expect(uiRes.headers.get('content-type')).toContain('text/html');
    const passThrough = await middlewares[0](new Request('http://localhost/users'), () => new Response('ok'));
    expect(await passThrough.text()).toBe('ok');
  });

  test('setup prefers app.get() dynamic routes when present', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' } } as any;
    const doc = SwaggerModule.createDocument({ getRoutes: () => [] }, base);
    const routes: Record<string, Function> = {};
    const fakeApp = { get: (path: string, fn: Function) => { routes[path] = fn; } };
    SwaggerModule.setup('api-docs', fakeApp, doc);
    expect(Object.keys(routes)).toEqual(['/api-docs/json', '/api-docs']);
  });

  test('setup keeps using middleware for Orbit apps that gained a DI app.get(token) helper', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' } } as any;
    const doc = SwaggerModule.createDocument({ getRoutes: () => [] }, base);
    const middlewares: any[] = [];
    const fakeApp = {
      get: (_token: any) => Promise.resolve(undefined),
      getRoutes: () => [],
      getContainer: () => ({}),
      use: (fn: any) => middlewares.push(fn),
    };
    SwaggerModule.setup('api-docs', fakeApp, doc);
    expect(middlewares).toHaveLength(1);
  });

  test('createDocument prepends the app global prefix unless ignoreGlobalPrefix is set', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' } } as any;
    const fakeApp = {
      getRoutes: () => [{ controller: UsersController }],
      getGlobalPrefix: () => 'api',
    };
    const doc = SwaggerModule.createDocument(fakeApp, base);
    expect(Object.keys(doc.paths)).toContain('/api/users');
    expect(Object.keys(doc.paths)).not.toContain('/users');

    const ignored = SwaggerModule.createDocument(fakeApp, base, { ignoreGlobalPrefix: true });
    expect(Object.keys(ignored.paths)).toContain('/users');

    const explicit = SwaggerModule.createDocument(fakeApp, base, { globalPrefix: 'v2' });
    expect(Object.keys(explicit.paths)).toContain('/v2/users');
  });

  test('setup can mount Swagger UI under the app global prefix with useGlobalPrefix', async () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' } } as any;
    const doc = SwaggerModule.createDocument({ getRoutes: () => [] }, base);
    const middlewares: any[] = [];
    const fakeApp = {
      getRoutes: () => [],
      getGlobalPrefix: () => '/api/',
      use: (fn: any) => middlewares.push(fn),
    };
    SwaggerModule.setup('docs', fakeApp, doc, { useGlobalPrefix: true });
    const jsonRes = await middlewares[0](new Request('http://localhost/api/docs/json'), () => new Response('next'));
    expect(jsonRes.headers.get('content-type')).toContain('application/json');
    const uiRes = await middlewares[0](new Request('http://localhost/api/docs'), () => new Response('next'));
    expect(uiRes.headers.get('content-type')).toContain('text/html');
  });

  test('createDocument understands object-form @Controller and route metadata ({ path, host })', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' } } as any;
    const { Controller, Get } = require('@galaxy-stack/orbit-core');
    @Controller({ path: 'v2/users', host: 'api.example.com' })
    class HostController {
      @Get({ path: 'stats', host: 'admin.example.com' })
      stats() {}
    }
    const doc = SwaggerModule.createDocument({ getRoutes: () => [{ controller: HostController }] }, base);
    expect(Object.keys(doc.paths)).toContain('/v2/users/stats');
  });

  test('setup throws for an unsupported app object', () => {
    const base = { openapi: '3.0.3', info: { title: 'T', version: '1' } } as any;
    const doc = SwaggerModule.createDocument({ getRoutes: () => [] }, base);
    expect(() => SwaggerModule.setup('api-docs', {}, doc)).toThrow('requires an Orbit application');
  });
});
