import type {Forecast, ForecastOptions, GeocodeResponse, GeocodeOptions} from './types.ts';
import {BaseApi} from '../core/index.ts';
import type {ClientOptions, RequestOptions} from '../core/index.ts';

const baseUrl = 'https://api.open-meteo.com/v1';

/*
Geocoding and the archive live on hosts of their own, so those methods pass an
absolute URL, which replaces `baseUrl` rather than being appended to it.
*/
const geocodingURL = 'https://geocoding-api.open-meteo.com/v1/search';
const archiveURL = 'https://archive-api.open-meteo.com/v1/archive';

interface OpenMeteoOptions extends ClientOptions {
    /*
    Where `geocode()` finds `/search`, and `archive()` finds `/archive`.

    A custom `baseUrl` is used for these too unless they are given, so that a
    mock or self-hosted server gets every request.
    */
    geocodingBaseUrl?: string,
    archiveBaseUrl?: string
}

class OpenMeteoApi extends BaseApi
{
    private readonly geocodingURL: string;

    private readonly archiveURL: string;

    constructor(options: OpenMeteoOptions = {})
    {
        const {geocodingBaseUrl, archiveBaseUrl, ...config} = options;

        super({baseUrl}, config);

        const urlOf = (base: string | undefined, path: string, fallback: string) => {
            const custom = base ?? config.baseUrl;
            return custom === undefined ? fallback : custom.replace(/\/+$/, '') + path;
        };

        this.geocodingURL = urlOf(geocodingBaseUrl, '/search', geocodingURL);
        this.archiveURL = urlOf(archiveBaseUrl, '/archive', archiveURL);

        this.ownOrigins.add(new URL(this.geocodingURL).origin);
        this.ownOrigins.add(new URL(this.archiveURL).origin);
    }

    /*
    A forecast for one point.

    Variable lists may be arrays -- they are comma-joined, which is the only
    form Open-Meteo accepts:

        api.forecast({
            latitude: 52.52,
            longitude: 13.41,
            hourly: ['temperature_2m', 'wind_speed_10m'],
            timezone: 'auto'
        });

    Asking for no variables at all is valid and returns only the metadata.
    */
    async forecast(options: ForecastOptions, config?: RequestOptions)
    {
        const url = '/forecast';
        return this.httpGet<Forecast>(url, {...options}, config);
    }

    /*
    Past weather, from the archive host. Same options; `start_date` and
    `end_date` are required there.
    */
    async archive(options: ForecastOptions, config?: RequestOptions)
    {
        return this.httpGet<Forecast>(this.archiveURL, {...options}, config);
    }

    /*
    Turn a place name into coordinates. Different host, hence the absolute URL.
    `results` is absent rather than empty when nothing matches.
    */
    async geocode(name: string, options?: GeocodeOptions, config?: RequestOptions)
    {
        return this.httpGet<GeocodeResponse>(this.geocodingURL, {
            name,
            count: options?.count,
            language: options?.language,
            format: options?.format
        }, config);
    }

}

export {OpenMeteoApi, baseUrl, geocodingURL, archiveURL}
export type {OpenMeteoOptions}
