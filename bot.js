// Импорт библиотек
import TelegramBot from "node-telegram-bot-api";
import dotenv from "dotenv";
import axios from "axios";
//++
import express from "express";

// Загружаем переменные окружения из .env файла
dotenv.config();

// Проверка наличия обязательных переменных окружения
if (!process.env.BOT_TOKEN || !process.env.API_URL) {
  throw new Error("❌ Не заданы BOT_TOKEN или API_URL в .env");
}

// Инициализация бота с polling
//const bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true });
const bot = new TelegramBot(process.env.BOT_TOKEN);

// URL API сервера
const API_URL = process.env.API_URL;
//++
const MODE = process.env.MODE || "polling";

// Состояние меню для каждого пользователя
const userStates = new Map();

// Основное меню
const getMainKeyboard = () => {
  return {
    reply_markup: {
      keyboard: [
        [{ text: "➕ Создать дело на сегодня" }],
        [{ text: "📋 Дела на сегодня" }],
      ],
      resize_keyboard: true,
    },
  };
};

// Меню для отмены действия
const getBackKeyboard = () => {
  return {
    reply_markup: {
      keyboard: [[{ text: "🔙 Назад" }]],
      resize_keyboard: true,
    },
  };
};

// ВЫБОР РЕЖИМА
if (MODE === "polling") {
  console.log("🔄 Запуск в режиме POLLING");
  await bot.deleteWebHook(); // Удаляем webhook (на всякий случай)
  bot.startPolling(); // Включаем polling
  console.log(`🤖 Бот запущен и опрашивает Telegram`);
} else if (MODE === "webhook") {
  console.log("🚀 Запуск в режиме WEBHOOK");

  if (!process.env.WEBHOOK_URL) {
    throw new Error("❌ Не задан WEBHOOK_URL для webhook режима");
  }

  // Создаем Express сервер
  const app = express();
  app.use(express.json());

  // Добавляем endpoint, который будет принимать сообщения от Telegram
  app.post("/webhook", (req, res) => {
    bot.processUpdate(req.body);
    res.sendStatus(200);
  });

  const PORT = process.env.PORT || 3000;
  app.listen(PORT, async () => {
    console.log(`🌐 Сервер запущен на порту ${PORT}`);

    // Удаляем старый webhook и ставим новый
    await bot.deleteWebHook();
    await bot.setWebHook(`${process.env.WEBHOOK_URL}/webhook`);

    console.log("✅ Webhook установлен");
  });
} else {
  throw new Error("❌ MODE должен быть polling или webhook");
}
//++

// console.log("🤖 Бот запущен и слушает команды...");

// Команда /start
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const username = msg.from.username || "Без ника";
  const telegramId = String(msg.from.id);

  try {
    // Пытаемся создать пользователя
    await axios.post(`${API_URL}/users`, { telegramId, username });

    // Если успешно - отправляем сообщение пользователю в Telegram
    return bot.sendMessage(
      chatId,
      `✅ Привет, ${username}! Вы успешно зарегистрированы.`,
      getMainKeyboard(),
    );
  } catch (err) {
    const status = err.response?.status;

    // ✅ Обрабатываем именно 409 Conflict
    if (status === 409) {
      try {
        // 1. Получаем пользователей
        const response = await axios.get(`${API_URL}/users`);

        if (!response.data?.success || !Array.isArray(response.data.data)) {
          throw new Error("Некорректный ответ API");
        }

        // 2. Ищем себя
        const user = response.data.data.find(
          (u) => u.telegramId === telegramId,
        );

        if (!user) {
          throw new Error("Пользователь не найден при обновлении");
        }

        // 3. Обновляем username
        await axios.put(`${API_URL}/users/${user.id}`, {
          username,
        });

        // Отправляем сообщение пользователю в Telegram
        return bot.sendMessage(
          chatId,
          `🔄 Вы уже зарегистрированы.\nИмя обновлено: ${username}`,
          getMainKeyboard(),
        );
      } catch (updateErr) {
        // Логируем ошибку для разработчика
        console.error(
          "Ошибка обновления:",
          updateErr.response?.data || updateErr.message,
        );

        // Отправляем пользователю в Telegram общий текст ошибки
        return bot.sendMessage(
          chatId,
          "⚠️ Ошибка при обновлении пользователя.",
        );
      }
    }

    // ❗ Любая другая ошибка
    // Логируем ошибку для разработчика
    console.error("Ошибка /start:", err.response?.data || err.message);

    // Отправляем пользователю в Telegram общий текст ошибки
    bot.sendMessage(chatId, "⚠️ Ошибка при регистрации. Попробуйте позже.");
  }
});

// Команда /help
bot.onText(/\/help/, (msg) => {
  const chatId = msg.chat.id;

  bot.sendMessage(
    chatId,
    `🛠 Доступные команды:
  /start — регистрация
  /info — информация о пользователе
  /delete — удаление данных пользователя`,
  );
});

// Команда /info
bot.onText(/\/info/, async (msg) => {
  const chatId = msg.chat.id;
  const telegramId = String(msg.from.id);

  try {
    // Запрашиваем список пользователей с сервера
    const response = await axios.get(`${API_URL}/users`);

    // Проверка структуры ответа API
    if (
      !response.data ||
      !response.data.success ||
      !Array.isArray(response.data.data)
    ) {
      throw new Error("Некорректный ответ API");
    }

    // Ищем пользователя по telegramId
    const user = response.data.data.find((u) => u.telegramId === telegramId);

    if (user) {
      // Форматируем дату в читаемый вид
      const formattedDate = new Date(user.createdAt).toLocaleString();

      // Отправляем сообщение пользователю в Telegram
      bot.sendMessage(
        chatId,
        `👤 Ваш ID: ${user.id}
Имя: ${user.username}
Дата регистрации: ${formattedDate}`,
      );
    } else {
      bot.sendMessage(chatId, "Вы ещё не зарегистрированы. Наберите /start");
    }
  } catch (err) {
    // Логируем ошибку для разработчика
    console.error("Ошибка /info:", err.response?.data || err.message);

    // Отправляем пользователю в Telegram общий текст ошибки
    bot.sendMessage(chatId, "Ошибка при получении данных.");
  }
});

// Команда /delete
bot.onText(/\/delete/, async (msg) => {
  const chatId = msg.chat.id;
  const telegramId = String(msg.from.id);

  try {
    // 1. Получаем список пользователей
    const response = await axios.get(`${API_URL}/users`);

    // Проверяем структуру ответа (как в /info)
    if (
      !response.data ||
      !response.data.success ||
      !Array.isArray(response.data.data)
    ) {
      throw new Error("Некорректный ответ API");
    }

    // 2. Ищем пользователя по telegramId
    const user = response.data.data.find((u) => u.telegramId === telegramId);

    // Если пользователь не найден
    if (!user) {
      return bot.sendMessage(
        chatId,
        "❌ Вы не зарегистрированы. Нечего удалять.",
      );
    }

    // 3. Удаляем пользователя по ID
    await axios.delete(`${API_URL}/users/${user.id}`);

    // Сообщаем об успехе
    bot.sendMessage(chatId, "🗑 Ваши данные успешно удалены.");
  } catch (err) {
    // Логируем реальную ошибку
    console.error("Ошибка /delete:", err.response?.data || err.message);

    // Отправляем пользователю в Telegram общий текст ошибки
    bot.sendMessage(chatId, "⚠️ Ошибка при удалении. Попробуйте позже.");
  }
});

// Обработка обычных сообщений и от кнопок
bot.on("message", async (msg) => {
  // Пропускаем команды
  if (!msg.text || msg.text.startsWith("/")) {
    return;
  }

  const chatId = msg.chat.id;
  const telegramId = String(msg.from.id);
  const state = userStates.get(telegramId);

  // Кнопка возврата в основное меню
  if (msg.text === "🔙 Назад") {
    userStates.delete(telegramId);

    return bot.sendMessage(chatId, "❌ Отменено.", getMainKeyboard());
  }

  // Кнопка создания дела
  if (msg.text === "➕ Создать дело на сегодня") {
    userStates.set(telegramId, "waiting_for_todo_title");

    return bot.sendMessage(
      chatId,
      "✏️ Напиши текст нового дела:",
      getBackKeyboard(),
    );
  }

  // Кнопка дел на сегодня
  if (msg.text === "📋 Дела на сегодня") {
    try {
      const response = await axios.get(`${API_URL}/todo`, {
        params: {
          telegramId,
          date: new Date().toISOString(),
          sort: "asc",
        },
      });

      if (!response.data?.success) {
        throw new Error("Backend вернул ошибку");
      }

      const todos = response.data.data;

      if (todos.length === 0) {
        return bot.sendMessage(
          chatId,
          "📭 На сегодня дел нет.",
          getMainKeyboard(),
        );
      }

      for (const todo of todos) {
        const status = todo.finishedAt ? "✅" : "🔹";

        const buttons = todo.finishedAt
          ? []
          : [
              [
                {
                  text: "✅ Выполнить",
                  callback_data: `todo:done:${todo.id}`,
                },
              ],
            ];

        await bot.sendMessage(chatId, `${status} ${todo.title}`, {
          reply_markup: {
            inline_keyboard: buttons,
          },
        });
      }

      return;
    } catch (err) {
      console.error("Ошибка получения дел:", err.response?.data || err.message);

      return bot.sendMessage(chatId, "⚠️ Не удалось получить список дел.");
    }
  }

  // Если бот ожидает название нового дела
  if (state === "waiting_for_todo_title") {
    const title = msg.text.trim();

    if (!title) {
      return bot.sendMessage(chatId, "⚠️ Название дела не может быть пустым.");
    }

    // Пытаемся создать дело
    try {
      const response = await axios.post(`${API_URL}/todo`, {
        telegramId,
        title,
        date: new Date().toISOString(),
      });

      if (!response.data?.success) {
        throw new Error("Backend вернул ошибку");
      }

      // Очищаем память бота для текущего пользователя
      userStates.delete(telegramId);

      bot.sendMessage(
        chatId,
        `✅ Дело создано:

${title}`,
        getMainKeyboard(),
      );
    } catch (err) {
      console.error("Ошибка создания дела:", err.response?.data || err.message);

      // Очищаем память бота для текущего пользователя
      userStates.delete(telegramId);

      bot.sendMessage(chatId, "⚠️ Не удалось создать дело.", getMainKeyboard());
    }

    return;
  }

  // Неизвестное сообщение
  bot.sendMessage(
    chatId,
    "Я понимаю только команды и кнопки 😄\nПопробуйте /help",
  );
});

// Обработка inline-кнопок
bot.on("callback_query", async (query) => {
  const callbackData = query.data;

  if (!callbackData?.startsWith("todo:done:")) {
    return;
  }

  const chatId = query.message.chat.id;
  const messageId = query.message.message_id;
  const todoId = callbackData.split(":")[2];

  try {
    await axios.put(`${API_URL}/todo/${todoId}`, {
      finishedAt: new Date().toISOString(),
    });

    // Убираем индикатор загрузки после нажатия
    await bot.answerCallbackQuery(query.id);

    // Корректируем текст сообщения
    const parts = query.message.text.trim().split(/\s+/);
    parts.shift();
    const newText = `✅ ${parts.join(" ")}`;

    // Обновляем текст сообщения
    await bot.editMessageText(newText, {
      chat_id: chatId,
      message_id: messageId,
    });
  } catch (err) {
    console.error("Ошибка выполнения дела:", err.response?.data || err.message);

    await bot.answerCallbackQuery(query.id, {
      text: "Не удалось выполнить дело",
      show_alert: true,
    });
  }
});
