.PHONY: verify verify-scripts verify-web
verify: verify-scripts verify-web
	docker compose --env-file deploy/archive-core.env -f deploy/compose.yml config --quiet
	docker compose --env-file deploy/archive-core.env -f deploy/compose.yml -f deploy/compose.public.yml config --quiet

verify-scripts:
	python3 scripts/check_core_pin.py
	python3 scripts/check_viewer_pin.py
	python3 -m unittest discover -s scripts -p 'test_*.py'
	for script in scripts/*.sh; do sh -n $$script || exit 1; done

verify-web:
	pnpm --dir web install --frozen-lockfile
	pnpm --dir web typecheck
	pnpm --dir web lint
	pnpm --dir web test
	pnpm --dir web build
