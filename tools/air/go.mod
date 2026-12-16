// air, the dev-loop supervisor for scripts/dev.sh ([D-71]) — see ../README.md.
// One module per tool, deliberately: a shared module makes MVS pick one
// dependency set for all of them, which broke osv-scanner ([D-75]).

module shoppinglist/tools/air

go 1.27.0

tool github.com/air-verse/air

require (
	dario.cat/mergo v1.0.2 // indirect
	github.com/air-verse/air v1.67.7 // indirect
	github.com/andybalholm/brotli v1.2.7 // indirect
	github.com/fatih/color v1.18.0 // indirect
	github.com/fsnotify/fsnotify v1.10.1 // indirect
	github.com/joho/godotenv v1.5.1 // indirect
	github.com/mattn/go-colorable v0.1.14 // indirect
	github.com/mattn/go-isatty v0.0.24 // indirect
	github.com/pelletier/go-toml v1.9.5 // indirect
	golang.org/x/sys v0.50.0 // indirect
)
