import {test, describe} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type {AddressInfo} from 'node:net';

import {BaseApi, encodeSegment} from '../../src/core/index.ts';
import {GithubApi} from '../../src/github/index.ts';
import {HttpbinApi} from '../../src/httpbin/index.ts';
import {OpenMeteoApi} from '../../src/openmeteo/index.ts';
import {mockFetch} from '../helpers/mock-fetch.ts';


/* A server whose body starts and never ends, until `t` is over. */
async function serve(t: {after: (fn: () => void) => void}, handler: http.RequestListener): Promise<string>
{
    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => {
        server.closeAllConnections();
        server.close();
    });

    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}


describe('which host gets the credentials', () => {

    for (const [url, expected] of [
        ['https://api.github.com/repos/a/b/issues?page=2', 'Bearer ghp_x'],
        ['https://evil.example/repos/a/b/issues?page=2', undefined],
        ['http://api.github.com/repos/a/b/issues?page=2', undefined],
        ['https://api.github.com.evil.example/repos/a/b/issues', undefined]
    ] as const) {
        test(`getPage ${url}`, async () => {
            const {fetchImpl, only} = mockFetch({'GET /repos/a/b/issues': {data: []}});
            const api = new GithubApi({fetch: fetchImpl, token: 'ghp_x', params: {key: 'k'}});

            await api.getPage(url);

            assert.equal(only().headers['authorization'], expected);
            assert.equal(only().params['key'], expected && 'k');
            assert.equal(only().headers['accept'], 'application/vnd.github+json');
        });
    }


    test('a header passed for the call itself is sent anywhere', async () => {
        const {fetchImpl, only} = mockFetch({'GET /x': {data: []}});
        await new GithubApi({fetch: fetchImpl}).getPage('https://other.example/x', {headers: {Authorization: 'mine'}});

        assert.equal(only().headers['authorization'], 'mine');
    });
});


describe('open-meteo base urls', () => {

    const point = {latitude: 1, longitude: 2};

    async function called(options: ConstructorParameters<typeof OpenMeteoApi>[0]): Promise<Array<string>>
    {
        const urls: Array<string> = [];
        const api = new OpenMeteoApi({
            ...options,
            params: {apikey: 'k'},
            fetch: async (input) => {
                const url = new URL(String(input));
                assert.equal(url.searchParams.get('apikey'), 'k');
                urls.push(url.origin + url.pathname);
                return Response.json({});
            }
        });

        await api.forecast(point);
        await api.archive(point);
        await api.geocode('Berlin');

        return urls;
    }


    test('the public hosts by default', async () => {
        assert.deepEqual(await called({}), [
            'https://api.open-meteo.com/v1/forecast',
            'https://archive-api.open-meteo.com/v1/archive',
            'https://geocoding-api.open-meteo.com/v1/search'
        ]);
    });


    test('a custom baseUrl gets everything', async () => {
        assert.deepEqual(await called({baseUrl: 'http://localhost:1/v1/'}), [
            'http://localhost:1/v1/forecast',
            'http://localhost:1/v1/archive',
            'http://localhost:1/v1/search'
        ]);
    });


    test('each can be set on its own', async () => {
        assert.deepEqual(await called({archiveBaseUrl: 'http://a', geocodingBaseUrl: 'http://g/v2'}), [
            'https://api.open-meteo.com/v1/forecast',
            'http://a/archive',
            'http://g/v2/search'
        ]);
    });
});


describe('cancelling', () => {

    for (const timeout of [undefined, 60_000]) {
        test(`the caller can cancel a slow body, timeout: ${timeout}`, async (t) => {
            const url = await serve(t, (_req, res) => void res.write('{"a":'));
            const controller = new AbortController();
            const res = await new HttpbinApi({baseUrl: url}).get({}, {signal: controller.signal, timeout});

            const body = res.json();
            setTimeout(() => controller.abort(new Error('changed my mind')), 20);

            await assert.rejects(body, /changed my mind/);
        });
    }


    test('the timeout does not cut off the body', async (t) => {
        const url = await serve(t, (_req, res) => {
            res.write('{"a":');
            setTimeout(() => res.end('1}'), 200);
        });
        const res = await new HttpbinApi({baseUrl: url}).get({}, {timeout: 100});

        assert.deepEqual(await res.json(), {a: 1});
    });
});


describe('requests', () => {

    test('a stream can be sent', async (t) => {
        const url = await serve(t, async (req, res) => {
            const chunks: Array<Buffer> = [];
            for await (const chunk of req) {
                chunks.push(chunk);
            }
            res.end(JSON.stringify({data: Buffer.concat(chunks).toString()}));
        });
        const res = await new HttpbinApi({baseUrl: url}).post(new Blob(['streamed']).stream());

        assert.equal((await res.json()).data, 'streamed');
    });


    test('basic auth is UTF-8', async () => {
        const {fetchImpl, only} = mockFetch({'GET /basic-auth/%D0%B0/%E2%82%AC': {data: {}}});
        await new HttpbinApi({fetch: fetchImpl}).basicAuth('а', '€');

        assert.equal(only().headers['authorization'], `Basic ${Buffer.from('а:€').toString('base64')}`);
    });


    test('dot segments are refused', async () => {
        assert.throws(() => encodeSegment('..'), TypeError);
        assert.throws(() => encodeSegment('.'), TypeError);
        assert.equal(encodeSegment('...'), '...');

        const {fetchImpl, calls} = mockFetch({});
        await assert.rejects(new GithubApi({fetch: fetchImpl}).getUser('..'), TypeError);
        assert.equal(calls.length, 0);
    });


    test('github search sends order, lists send direction', async () => {
        const {fetchImpl, calls} = mockFetch({
            'GET /search/repositories': {data: {}},
            'GET /search/users': {data: {}},
            'GET /search/issues': {data: {}},
            'GET /users/a/repos': {data: []}
        });
        const api = new GithubApi({fetch: fetchImpl});

        await api.searchRepositories('q', {sort: 'stars', direction: 'asc'});
        await api.searchUsers('q', {sort: 'joined', direction: 'asc'});
        await api.searchIssues('q', {sort: 'created', direction: 'asc'});
        await api.getUserRepos('a', {direction: 'asc'});

        assert.deepEqual(calls.slice(0, 3).map(({params}) => [params['order'], params['direction']]), [
            ['asc', undefined], ['asc', undefined], ['asc', undefined]
        ]);
        assert.deepEqual(calls[3]?.params, {direction: 'asc'});
    });


    test('BaseApi is still usable on its own', () => {
        assert.equal(new BaseApi({baseUrl: 'https://x.example/'}).baseUrl, 'https://x.example');
    });
});
