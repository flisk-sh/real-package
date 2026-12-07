// A small hand-picked list of widely used names, to notice a name that is one slip away from one of them. A match is a
// hint to look twice and nothing more: many unrelated packages have similar names for good reasons.
import type { Ecosystem } from "./registry";

const words = (text: string) => text.trim().split(/\s+/);

export const POPULAR: Record<Ecosystem, string[]> = {
	npm: words(`
		react react-dom next vue nuxt svelte angular express fastify koa hono lodash underscore ramda axios node-fetch
		request got undici chalk commander yargs inquirer debug dotenv cross-env typescript ts-node tsx esbuild webpack
		vite rollup parcel babel-core @babel/core eslint prettier jest mocha vitest playwright puppeteer cypress zod
		ajv joi yup moment dayjs date-fns uuid nanoid classnames clsx tailwindcss postcss autoprefixer sass
		styled-components redux zustand mobx rxjs immer graphql @apollo/client prisma @prisma/client mongoose mongodb
		mysql mysql2 redis ioredis sequelize knex drizzle-orm socket.io ws cors helmet morgan body-parser cookie-parser
		multer jsonwebtoken bcrypt bcryptjs passport nodemailer winston pino bluebird async glob rimraf mkdirp fs-extra
		chokidar semver minimist shelljs execa sharp cheerio jsdom marked openai @anthropic-ai/sdk
		@modelcontextprotocol/sdk @types/node @types/react aws-sdk firebase stripe electron three d3 jquery bootstrap
		nodemon pm2 concurrently husky lint-staged crypto-js form-data qs mime colors ora
	`),
	pypi: words(`
		requests urllib3 numpy pandas scipy matplotlib scikit-learn torch tensorflow keras transformers django flask
		fastapi uvicorn gunicorn starlette pydantic sqlalchemy psycopg2 psycopg2-binary pymongo redis celery boto3
		botocore awscli google-cloud-storage azure-core httpx aiohttp beautifulsoup4 lxml selenium playwright scrapy
		pillow opencv-python pytest tox black ruff flake8 mypy pylint isort click typer rich tqdm colorama pyyaml toml
		python-dotenv python-dateutil pytz six setuptools wheel pip virtualenv poetry certifi charset-normalizer idna
		cryptography pyjwt bcrypt paramiko jinja2 markupsafe werkzeug openai anthropic langchain mcp jupyter notebook
		ipython seaborn plotly streamlit gradio nltk spacy sympy networkx openpyxl protobuf grpcio packaging attrs
	`),
};

const squash = (name: string) => name.toLowerCase().replace(/[-_.@/]/g, "");

/** True when one insert, delete, change or swap of neighbours turns `a` into `b`. */
export function oneSlip(a: string, b: string): boolean {
	if (a === b || Math.abs(a.length - b.length) > 1) return false;
	let i = 0;
	while (i < a.length && a[i] === b[i]) i++;
	if (a.length === b.length)
		return (
			a.slice(i + 1) === b.slice(i + 1) ||
			(a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
		);
	const [long, short] = a.length > b.length ? [a, b] : [b, a];
	return long.slice(i + 1) === short.slice(i);
}

/** The popular name this one is close to, or undefined; never for a popular name itself. */
export function nearName(ecosystem: Ecosystem, name: string): string | undefined {
	const list = POPULAR[ecosystem];
	const lower = name.toLowerCase();
	if (list.includes(lower)) return undefined;
	return (
		list.find((p) => squash(p) === squash(lower)) ??
		list.find((p) => p.length >= 4 && oneSlip(lower, p))
	);
}
