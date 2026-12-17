import { describe, test, expect } from 'bun:test';
import 'reflect-metadata';
import { Controller, Get, Post, Delete, Body as BodyParam, Param } from '@galaxy-stack/orbit-core';
import {
  SwaggerModule,
  DocumentBuilder,
  ApiTags,
  ApiBearerAuth,
  ApiSecurity,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiBody,
  ApiProperty,
  ApiPropertyOptional,
  ApiExcludeEndpoint,
  ApiExcludeController,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiInternalServerErrorResponse,
  API_PROPERTY_METADATA,
} from './index';

class CreateUserDto {
  @ApiProperty({ description: 'User name', example: 'Ada', minLength: 1, maxLength: 50, pattern: '^[a-z]+$' })
  name!: string;

  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 120, default: 18 })
  age?: number;

  @ApiProperty({ enum: ['admin', 'user'], nullable: true })
  role?: string;

  hidden?: string;
}

class ChildDto {
  @ApiProperty()
  id!: string;
}

class ParentDto {
  @ApiProperty({ type: [ChildDto] })
  children!: ChildDto[];
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
class UsersController {
  @Get()
  @ApiOperation({ summary: 'List users', description: 'Returns all users', operationId: 'listUsers', deprecated: true })
  @ApiQuery({ name: 'page', type: Number, description: 'Page number', required: false })
  @ApiQuery({ name: 'search', type: String, required: true })
  @ApiOkResponse({ description: 'OK', type: ParentDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Bad' })
  list() { return []; }

  @Get(':id')
  @ApiParam({ name: 'id', description: 'User id', type: String, example: 'u1' })
  @ApiQuery({ name: 'x-tenant', type: String, description: 'Tenant', required: false })
  @ApiNotFoundResponse({ description: 'Missing' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiInternalServerErrorResponse()
  getOne(@Param('id') id: string) { void id; return {}; }

  @Post()
  @ApiBody({ type: CreateUserDto, description: 'New user', required: true })
  @ApiCreatedResponse({ type: CreateUserDto })
  create(@BodyParam() body: CreateUserDto) { void body; return {}; }

  @Post('bulk')
  @ApiBody({ type: CreateUserDto, isArray: true, required: false })
  @ApiResponse({ status: 202, description: 'Accepted', type: String })
  bulk() { return {}; }

  @Delete(':id')
  @ApiExcludeEndpoint()
  remove(@Param('id') id: string) { void id; return {}; }
}

@ApiExcludeController()
@Controller('hidden')
class HiddenController {
  @Get()
  hidden() { return 'hidden'; }
}

@ApiTags('secure')
@Controller('secure')
class SecureController {
  @Get()
  @ApiBearerAuth('jwt')
  secureBearer() { return {}; }

  @Get('oauth')
  @ApiSecurity('oauth2', ['read'])
  secureOAuth() { return {}; }
}

describe('Swagger extra decorators and explorer paths', () => {
  test('all response/param/header/consumes/produces/exclude decorators reach the document', () => {
    const config = new DocumentBuilder().setTitle('Extra').setVersion('1.0').build();
    const doc = SwaggerModule.createDocument(
      { getRoutes: () => [] },
      config,
      { include: [UsersController, HiddenController, SecureController] as any[] }
    );

    expect(doc.paths['/users']).toBeDefined();
    expect(doc.paths['/hidden']).toBeUndefined();
    expect(doc.paths['/users/:id']).toBeDefined();
    expect(doc.paths['/users/bulk']).toBeDefined();
    expect(doc.paths['/users/:id']?.delete).toBeUndefined();

    const listOp: any = (doc.paths['/users'] as any).get;
    expect(listOp.summary).toBe('List users');
    expect(listOp.description).toBe('Returns all users');
    expect(listOp.operationId).toBe('listUsers');
    expect(listOp.deprecated).toBe(true);
    expect(listOp.tags).toEqual(['users']);
    expect(listOp.security).toEqual([{ bearer: [] }]);
    expect(listOp.parameters.map((p: any) => p.name)).toEqual(expect.arrayContaining(['page', 'search']));

    const createOp: any = (doc.paths['/users'] as any).post;
    expect(createOp.responses['201']).toBeDefined();
    expect(createOp.requestBody.content['application/json'].schema.$ref).toBe('#/components/schemas/CreateUserDto');

    const bulkOp: any = (doc.paths['/users/bulk'] as any).post;
    expect(bulkOp.requestBody.required).toBe(false);
    expect(bulkOp.requestBody.content['application/json'].schema.type).toBe('array');
    expect(bulkOp.responses['202']).toBeDefined();

    const getOp: any = (doc.paths['/users/:id'] as any).get;
    expect(getOp.responses['404']).toBeDefined();
    expect(getOp.responses['401']).toBeDefined();
    expect(getOp.responses['403']).toBeDefined();
    expect(getOp.responses['500']).toBeDefined();
    expect(getOp.parameters.find((p: any) => p.name === 'id')).toMatchObject({ in: 'path', required: true, example: 'u1' });
    expect(getOp.parameters.find((p: any) => p.name === 'x-tenant')).toMatchObject({ in: 'query', required: false });

    const createSchema = (doc.components as any).schemas.CreateUserDto;
    expect(createSchema.properties.name).toMatchObject({
      type: 'string', description: 'User name', example: 'Ada', minLength: 1, maxLength: 50, pattern: '^[a-z]+$',
    });
    expect(createSchema.properties.age).toMatchObject({ type: 'number', minimum: 0, maximum: 120, default: 18 });
    expect(createSchema.properties.role).toMatchObject({ enum: ['admin', 'user'], nullable: true });
    expect(createSchema.required).toEqual(['name', 'role']);
    expect(createSchema.properties.hidden).toBeUndefined();
    // ApiPropertyOptional marks the property optional
    expect(createSchema.required).not.toContain('age');
    expect(createSchema.required).not.toContain('hidden');

    expect((doc.components as any).schemas.ParentDto.properties.children).toEqual({
      type: 'array',
      items: { $ref: '#/components/schemas/ChildDto' },
    });

    const secureBearer: any = (doc.paths['/secure'] as any).get;
    expect(secureBearer.security).toEqual([{ jwt: [] }]);
    const secureOAuth: any = (doc.paths['/secure/oauth'] as any).get;
    expect(secureOAuth.security).toEqual([{ oauth2: ['read'] }]);

    // ApiProperty maps store metadata per class
    const propMeta = Reflect.getMetadata(API_PROPERTY_METADATA, CreateUserDto) as Map<string, any>;
    expect(propMeta.has('name')).toBe(true);
    expect(propMeta.has('hidden')).toBe(false);
    expect(propMeta.get('age')?.required).toBe(false);
  });

  test('setup mounts GET json and UI routes and can disable UI; getDocument returns latest', async () => {
    const config = new DocumentBuilder().setTitle('UI Test').setVersion('2.0').build();
    const doc = SwaggerModule.createDocument({ getRoutes: () => [] }, config, { include: [UsersController] as any[] });
    expect(SwaggerModule.getDocument()).toBe(doc);

    const routes: Record<string, Function> = {};
    SwaggerModule.setup('docs', { get: (path: string, handler: Function) => { routes[path] = handler; } }, doc);
    expect(Object.keys(routes)).toEqual(['/docs/json', '/docs']);

    const jsonRes = routes['/docs/json']();
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get('content-type')).toBe('application/json');
    expect((await jsonRes.json()).info.title).toBe('UI Test');
    const uiRes = routes['/docs']();
    expect(uiRes.headers.get('content-type')).toBe('text/html');
    expect(await uiRes.text()).toContain('Swagger UI');
    expect(await (await routes['/docs']()).text()).toContain('/docs/json');

    const jsonOnly: Record<string, Function> = {};
    SwaggerModule.setup('/api', { get: (path: string, handler: Function) => { jsonOnly[path] = handler; } }, doc, { jsonDocumentUrl: '/openapi.json', swaggerUiEnabled: false });
    expect(Object.keys(jsonOnly)).toEqual(['/openapi.json']);
  });

  test('createDocument tolerates app objects with controllers/getControllers/container shapes', () => {
    const config = new DocumentBuilder().setTitle('Shapes').setVersion('1').build();
    const a = SwaggerModule.createDocument({ controllers: [UsersController] }, config);
    expect(a.paths['/users']).toBeDefined();

    const b = SwaggerModule.createDocument({ getControllers: () => [UsersController] }, config);
    expect(b.paths['/users']).toBeDefined();

    const providersMap = new Map<any, any>([[UsersController, { provider: UsersController }]]);
    const c = SwaggerModule.createDocument({ getContainer: () => ({ providersMap }) }, config);
    expect(c.paths['/users']).toBeDefined();

    const d = SwaggerModule.createDocument({ container: { providers: new Map([[UsersController, {}]]) } }, config);
    expect(d.paths['/users']).toBeDefined();

    const e = SwaggerModule.createDocument({}, config);
    expect(e.paths).toEqual({});

    const f = SwaggerModule.createDocument({ getRoutes: () => [{ controller: UsersController }, { controller: UsersController }] }, config);
    expect(f.paths['/users']).toBeDefined();

    // include option wins over app metadata
    const g = SwaggerModule.createDocument({ controllers: [HiddenController] }, config, { include: [SecureController] as any[] });
    expect(g.paths['/secure']).toBeDefined();
    expect(g.paths['/hidden']).toBeUndefined();
  });

  test('DocumentBuilder full document fields and security schemes', () => {
    const doc = new DocumentBuilder()
      .setTitle('T')
      .setDescription('D')
      .setVersion('3.1')
      .setTermsOfService('https://terms')
      .setContact('Name', 'https://site', 'mail@example.com')
      .setLicense('MIT', 'https://license')
      .setExternalDoc('Docs', 'https://docs')
      .addServer('https://api.example.com', 'prod', { env: { default: 'prod', description: 'env', enum: ['prod', 'dev'] } })
      .addTag('users', 'User routes', { description: 'more', url: 'https://docs/users' })
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'jwt')
      .addApiKey({ name: 'X-Key', in: 'header' }, 'apikey')
      .addBasicAuth({ type: 'http', scheme: 'basic' }, 'basic')
      .addOAuth2({ authorizationCode: { authorizationUrl: 'https://auth', tokenUrl: 'https://token', scopes: { read: 'Read' } } }, 'oauth')
      .addSecurityRequirements('jwt', ['read'])
      .build();

    expect(doc.openapi).toBe('3.0.3');
    expect(doc.info).toMatchObject({
      title: 'T', description: 'D', version: '3.1', termsOfService: 'https://terms',
      contact: { name: 'Name', url: 'https://site', email: 'mail@example.com' },
      license: { name: 'MIT', url: 'https://license' },
    });
    expect((doc as any).externalDocs).toEqual({ description: 'Docs', url: 'https://docs' });
    expect(doc.servers).toEqual([{ url: 'https://api.example.com', description: 'prod', variables: { env: { default: 'prod', description: 'env', enum: ['prod', 'dev'] } } }]);
    expect(doc.tags).toEqual([{ name: 'users', description: 'User routes', externalDocs: { description: 'more', url: 'https://docs/users' } }]);
    expect((doc.components as any).securitySchemes.jwt.scheme).toBe('bearer');
    expect((doc.components as any).securitySchemes.apikey.name).toBe('X-Key');
    expect((doc.components as any).securitySchemes.basic.scheme).toBe('basic');
    expect((doc.components as any).securitySchemes.oauth.flows.authorizationCode.scopes.read).toBe('Read');
    expect((doc as any).security).toEqual([{ jwt: ['read'] }]);
  });
});