const CACHE_NAME = 'devo-music-v1';

// Список файлов для кэширования (основные ресурсы приложения)
const ASSETS = [
  './',
  './index.html',
  'https://cdn.tailwindcss.com',
  'https://telegram.org/js/telegram-web-app.js',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;700;900&display=swap'
];

// Установка Service Worker: кэшируем основные файлы
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('[SW] Кэширование основных файлов...');
        return cache.addAll(ASSETS);
      })
      .then(() => {
        console.log('[SW] Основные файлы закэшированы');
        return self.skipWaiting();
      })
      .catch((err) => {
        console.error('[SW] Ошибка кэширования:', err);
      })
  );
});

// Активация: удаляем старые кэши
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => {
            console.log('[SW] Удаление старого кэша:', name);
            return caches.delete(name);
          })
      );
    }).then(() => {
      console.log('[SW] Service Worker активирован');
      return self.clients.claim();
    })
  );
});

// Обработка запросов: стратегия "Cache First, then Network"
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Пропускаем запросы к Firebase (они не кэшируются)
  if (url.hostname.includes('firebase') || 
      url.hostname.includes('googleapis.com') ||
      url.hostname.includes('gstatic.com')) {
    return;
  }

  // Пропускаем POST-запросы
  if (request.method !== 'GET') {
    return;
  }

  event.respondWith(
    caches.match(request)
      .then((cachedResponse) => {
        // Если есть в кэше - возвращаем
        if (cachedResponse) {
          // В фоне обновляем кэш (для статических ресурсов)
          if (url.pathname.endsWith('.html') || 
              url.pathname.endsWith('.css') || 
              url.pathname.endsWith('.js')) {
            fetch(request)
              .then((networkResponse) => {
                if (networkResponse.ok) {
                  caches.open(CACHE_NAME).then((cache) => {
                    cache.put(request, networkResponse.clone());
                  });
                }
              })
              .catch(() => {});
          }
          return cachedResponse;
        }

        // Если нет в кэше - запрашиваем из сети
        return fetch(request)
          .then((networkResponse) => {
            // Кэшируем успешные ответы
            if (networkResponse.ok && 
                (request.destination === 'image' || 
                 request.destination === 'font' ||
                 url.pathname.endsWith('.css') ||
                 url.pathname.endsWith('.js'))) {
              const responseToCache = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, responseToCache);
              });
            }
            return networkResponse;
          })
          .catch((error) => {
            console.error('[SW] Ошибка сети:', error);
            // Для изображений возвращаем заглушку
            if (request.destination === 'image') {
              return new Response('', { 
                status: 200, 
                headers: { 'Content-Type': 'image/svg+xml' } 
              });
            }
            throw error;
          });
      })
  );
});

// Обработка push-уведомлений
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'DEVO Music';
  const options = {
    body: data.body || 'Новое уведомление',
    icon: data.icon || '/icon-192.png',
    badge: '/badge-72.png',
    tag: data.tag || 'default',
    requireInteraction: false,
    silent: true,
    data: data.data || {}
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// Обработка клика по уведомлению
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        if (clientList.length > 0) {
          const client = clientList[0];
          client.focus();
          // Отправляем сообщение в приложение
          client.postMessage({
            type: 'NOTIFICATION_CLICK',
            data: event.notification.data
          });
        } else {
          clients.openWindow('/');
        }
      })
  );
});

// Обработка сообщений от приложения
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
