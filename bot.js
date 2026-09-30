// Импорт библиотек
import TelegramBot from "node-telegram-bot-api";
import dotenv from "dotenv";
import axios from "axios";
import { Calendar } from "telegram-inline-calendar";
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

const calendar = new Calendar(bot, {
  date_format: "YYYY-MM-DD",
  language: "ru",
  start_week_day: 1,
  close_calendar: true,
});

// Основное меню
const getMainKeyboard = () => {
  return {
    reply_markup: {
      keyboard: [
        [
          { text: "➕ Создать дело на сегодня" },
          { text: "➕ Создать дело на дату" },
        ],
        [
          { text: "📋 Дела на сегодня" },
          { text: "📅 Дела на завтра" },
        ],
        [{ text: "🗂️ Все мои дела" }],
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
  app.listen(PORT, "127.0.0.1", async () => {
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

const pad = (value) => String(value).padStart(2, "0");
const MOSCOW_TIME_ZONE = "Europe/Moscow";
const moscowDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: MOSCOW_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const getMoscowParts = (date = new Date()) =>
  Object.fromEntries(
    moscowDateTimeFormatter.formatToParts(date)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, Number(value)]),
  );

const moscowDateWithOffset = (days = 0) => {
  const { year, month, day } = getMoscowParts();
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};

const dateWithOffset = (days) => moscowDateWithOffset(days);
const dateOneYearAhead = () => {
  const { year, month, day } = getMoscowParts();
  const date = new Date(Date.UTC(year + 1, month - 1, day));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};

const closeCalendar = async (chatId) => {
  const messageId = calendar.chats.get(chatId);
  if (messageId) {
    try {
      await bot.deleteMessage(chatId, messageId);
    } catch (err) {
      // Сообщение могло быть удалено библиотекой после выбора даты.
    }
    calendar.chats.delete(chatId);
  }
};

const todoButtons = (todo) =>
  todo.finishedAt
    ? []
    : [
        [
          { text: "✅ Выполнить", callback_data: `todo:done:${todo.id}` },
        ],
        [
          { text: "✏️", callback_data: `todo:edit:${todo.id}` },
          { text: "➡️", callback_data: `todo:date:${todo.id}` },
          { text: "🗑", callback_data: `todo:delete:${todo.id}` },
        ],
      ];

const todoText = (todo) => `${todo.finishedAt ? "✅" : "🔹"} ${todo.title}`;
const todoTitleFromMessage = (text) => {
  const parts = text.trim().split(/\s+/);
  parts.shift();
  return parts.join(" ");
};

const loadTodos = async (telegramId, date) => {
  const response = await axios.get(`${API_URL}/todo`, {
    params: { telegramId, date, sort: "asc" },
  });
  if (!response.data?.success || !Array.isArray(response.data.data)) {
    throw new Error("Некорректный ответ API");
  }
  return response.data.data;
};

const sendTodoList = async (chatId, todos, emptyMessage) => {
  if (todos.length === 0) {
    return bot.sendMessage(chatId, emptyMessage, getMainKeyboard());
  }
  for (const todo of todos) {
    await bot.sendMessage(chatId, todoText(todo), {
      reply_markup: { inline_keyboard: todoButtons(todo) },
    });
  }
};

const sendTodos = async (chatId, telegramId, date, emptyMessage) => {
  const todos = await loadTodos(telegramId, date);
  return sendTodoList(chatId, todos, emptyMessage);
};

let lastScheduledReminderDate = null;

const sendScheduledReminders = async () => {
  const { year, month, day, hour, minute } = getMoscowParts();
  // The 30-second interval can start just after the first minute boundary.
  // Allow the first two minutes of the 09:00 hour so a restart at 09:00:xx
  // does not skip the reminder entirely.
  if (hour !== 9 || minute > 1) return;

  const today = `${year}-${pad(month)}-${pad(day)}`;
  if (lastScheduledReminderDate === today) return;
  lastScheduledReminderDate = today;

  try {
    const response = await axios.get(`${API_URL}/users`);
    if (!response.data?.success || !Array.isArray(response.data.data)) {
      throw new Error("Некорректный ответ API пользователей");
    }

    for (const user of response.data.data) {
      try {
        const todos = await loadTodos(user.telegramId, today);
        const activeTodos = todos.filter((todo) => !todo.finishedAt);
        if (activeTodos.length === 0) continue;

        await bot.sendMessage(
          user.telegramId,
          "🌅 Доброе утро! Вот твои дела на сегодня. Пусть день будет продуктивным!",
        );
        await sendTodoList(user.telegramId, activeTodos, "📭 На сегодня дел нет.");
      } catch (error) {
        console.error(
          `Ошибка утреннего напоминания для ${user.telegramId}:`,
          error.response?.data || error.message,
        );
      }
    }
  } catch (error) {
    console.error("Ошибка планировщика утренних напоминаний:", error.response?.data || error.message);
  }
};

setInterval(sendScheduledReminders, 30_000);

const createTodo = async (chatId, telegramId, title, date) => {
  await axios.post(`${API_URL}/todo`, { telegramId, title, date });
  userStates.delete(telegramId);
  return bot.sendMessage(chatId, `✅ Дело создано:\n\n${title}`, getMainKeyboard());
};

// Обработка обычных сообщений и кнопок меню.
bot.on("message", async (msg) => {
  if (!msg.text || msg.text.startsWith("/")) return;

  const chatId = msg.chat.id;
  const telegramId = String(msg.from.id);
  const state = userStates.get(telegramId);

  if (msg.text === "🔙 Назад") {
    userStates.delete(telegramId);
    await closeCalendar(chatId);
    return bot.sendMessage(chatId, "❌ Отменено.", getMainKeyboard());
  }

  if (msg.text === "➕ Создать дело на сегодня") {
    userStates.set(telegramId, { action: "waiting_for_todo_title" });
    return bot.sendMessage(chatId, "✏️ Напиши текст нового дела:", getBackKeyboard());
  }

  if (msg.text === "➕ Создать дело на дату") {
    userStates.set(telegramId, { action: "waiting_for_todo_date_title" });
    return bot.sendMessage(chatId, "✏️ Напиши текст нового дела:", getBackKeyboard());
  }

  const listRequests = {
    "📋 Дела на сегодня": [dateWithOffset(0), "📭 На сегодня дел нет."],
    "📅 Дела на завтра": [dateWithOffset(1), "📭 На завтра дел нет."],
    "🗂️ Все мои дела": [dateOneYearAhead(), "📭 Дел нет."],
  };
  if (listRequests[msg.text]) {
    try {
      await sendTodos(chatId, telegramId, listRequests[msg.text][0], listRequests[msg.text][1]);
    } catch (err) {
      console.error("Ошибка получения дел:", err.response?.data || err.message);
      await bot.sendMessage(chatId, "⚠️ Не удалось получить список дел.", getMainKeyboard());
    }
    return;
  }

  if (state?.action === "waiting_for_todo_title" || state?.action === "waiting_for_todo_date_title") {
    const title = msg.text.trim();
    if (!title) return bot.sendMessage(chatId, "⚠️ Название дела не может быть пустым.");
    if (state.action === "waiting_for_todo_date_title") {
      userStates.set(telegramId, { action: "waiting_for_todo_date", title });
      calendar.startNavCalendar(msg);
      return;
    }
    try {
      await createTodo(chatId, telegramId, title, dateWithOffset(0));
    } catch (err) {
      console.error("Ошибка создания дела:", err.response?.data || err.message);
      userStates.delete(telegramId);
      await bot.sendMessage(chatId, "⚠️ Не удалось создать дело.", getMainKeyboard());
    }
    return;
  }

  if (state?.action === "editing_todo_title") {
    const title = msg.text.trim();
    if (!title) return bot.sendMessage(chatId, "⚠️ Название дела не может быть пустым.");
    try {
      const response = await axios.put(`${API_URL}/todo/${state.todoId}`, { title });
      const todo = response.data?.data || { id: state.todoId, title };
      userStates.delete(telegramId);
      await bot.sendMessage(chatId, "✅ Дело обновлено.", getMainKeyboard());
      await bot.editMessageText(todoText(todo), {
        chat_id: chatId,
        message_id: state.messageId,
        reply_markup: { inline_keyboard: todoButtons(todo) },
      });
    } catch (err) {
      console.error("Ошибка редактирования дела:", err.response?.data || err.message);
      userStates.delete(telegramId);
      await bot.sendMessage(chatId, "⚠️ Не удалось обновить дело.", getMainKeyboard());
    }
    return;
  }

  await bot.sendMessage(chatId, "Я понимаю только команды и кнопки 😄\nПопробуйте /help");
});

// Обработка календаря и inline-кнопок.
bot.on("callback_query", async (query) => {
  const chatId = query.message?.chat?.id;
  if (!chatId) return;

  if (query.message.message_id === calendar.chats.get(chatId)) {
    const selectedDate = calendar.clickButtonCalendar(query);
    await bot.answerCallbackQuery(query.id);
    if (selectedDate === -1) return;

    const telegramId = String(query.from.id);
    const state = userStates.get(telegramId);
    try {
      if (state?.action === "waiting_for_todo_date") {
        await createTodo(chatId, telegramId, state.title, selectedDate);
      } else if (state?.action === "editing_todo_date") {
        await axios.put(`${API_URL}/todo/${state.todoId}`, { dueDate: selectedDate });
        userStates.delete(telegramId);
        await bot.sendMessage(chatId, "✅ Дата дела обновлена.", getMainKeyboard());
      }
    } catch (err) {
      console.error("Ошибка сохранения даты:", err.response?.data || err.message);
      userStates.delete(telegramId);
      await bot.sendMessage(chatId, "⚠️ Не удалось сохранить дату.", getMainKeyboard());
    }
    return;
  }

  const [prefix, action, todoId] = (query.data || "").split(":");
  if (prefix !== "todo" || !action || !todoId) return;
  const telegramId = String(query.from.id);
  const messageId = query.message.message_id;

  try {
    if (action === "done") {
      await axios.put(`${API_URL}/todo/${todoId}`, { finishedAt: new Date().toISOString() });
      await bot.editMessageText(`✅ ${todoTitleFromMessage(query.message.text)}`, {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      });
    } else if (action === "edit") {
      userStates.set(telegramId, { action: "editing_todo_title", todoId, messageId });
      await bot.sendMessage(chatId, "✏️ Введи новый текст дела:", getBackKeyboard());
    } else if (action === "date") {
      userStates.set(telegramId, {
        action: "editing_todo_date",
        todoId,
        messageId,
        title: todoTitleFromMessage(query.message.text),
      });
      await bot.sendMessage(chatId, "📅 Выбери новую дату:", getBackKeyboard());
      calendar.startNavCalendar({ chat: { id: chatId } });
    } else if (action === "delete") {
      await axios.delete(`${API_URL}/todo/${todoId}`);
      await bot.deleteMessage(chatId, messageId);
    }
    await bot.answerCallbackQuery(query.id);
  } catch (err) {
    console.error("Ошибка изменения дела:", err.response?.data || err.message);
    await bot.answerCallbackQuery(query.id, { text: "Не удалось изменить дело", show_alert: true });
  }
});
