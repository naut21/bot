const config = {
  bot_name: "Tusum",
  bot_image: "https://patiu.giize.com/l.jpeg",
  api_key: "sylph-20bb3a73",
  creator: ["5212431268546", "50498273976"],
  messages: {
    creator: "Este comando solo puede ser utilizado por el creador.",
    welcome: "Hola @user bienvenido a @group: @desc",
    bye: "Adiós @user, salió de @group"
  }
}
goobal.config = config
globalThis.botName = config.bot_name
globalThis.botImage = config.bot_image
globalThis.apiKey = config.api_key

export config
