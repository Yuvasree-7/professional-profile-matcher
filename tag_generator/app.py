from flask import Flask, request, jsonify
from flask_cors import CORS
from tag_generator import TagGenerator
import os

app = Flask(__name__)
CORS(app)  # Enable CORS for all routes

tag_generator = TagGenerator()

@app.route('/generate-tags', methods=['POST'])
def generate_tags():
    try:
        data = request.get_json()
        description = data.get('description', '')
        max_tags = int(data.get('max_tags', 10))
        
        if not description:
            return jsonify({
                'error': 'No description provided',
                'tags': []
            }), 400
            
        tags = tag_generator.generate_tags(description, max_tags)
        
        return jsonify({
            'success': True,
            'tags': tags
        })
        
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e),
            'tags': []
        }), 500

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5001))
    app.run(host='0.0.0.0', port=port, debug=True)
